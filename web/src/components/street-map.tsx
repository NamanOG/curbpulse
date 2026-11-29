'use client';
// the street. everything is drawn as maplibre layers (not html markers) so labels can't pile on
// top of each other: maplibre drops a label that would collide and keeps the icon.
//   zones: a coloured parking P on the spot with a label beside it: the name and, in words, how many bays are free
//   vans: lucide van on a round puck = moving (a chevron shows which way), rounded square = stopped outside a zone, red = predicted conflict.
//         vans parked in a zone are counted in its label, not drawn again on top of it
//   lines: blue dashed = where a van is heading (faint unless picked), red dashed = heading into a conflict,
//          heavy ink dashes with a white edge = the suggested move to another zone
//   discovered curbs: lucide map pin with a plus, magenta
// the map follows the appearance setting: two palettes below, never an inversion
import maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap, MapLayerMouseEvent } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { stripFor, zoneStatus, type Tone } from './curb-strip';
import { CHEVRON, CURB, strokeIcon, VAN } from './lucide-canvas';
import type { State } from '@/lib/store';
import { curbs, isStopped, type Selection } from '@/lib/derive';
import { pathLen, route } from '@/lib/roads';

const CENTER: [number, number] = [77.6035, 12.9785];
const BASE_STYLE = 'https://tiles.openfreemap.org/styles/positron';
// label fonts ship with the app (web/public/glyphs), so labels don't depend on the tile host
const glyphs = () => `${window.location.origin}/glyphs/{fontstack}/{range}.pbf`;
const fallback = (p: Pal): maplibregl.StyleSpecification => ({ version: 8, sources: {}, glyphs: glyphs(), layers: [{ id: 'bg', type: 'background', paint: { 'background-color': p.bg } }] });
const OURS_LAYERS = new Set(['zone-fill', 'zone-line', 'trails', 'links', 'moves-casing', 'moves', 'moves-sent', 'move-ends', 'selected', 'curbs', 'van-heading', 'vans', 'zone-bays', 'zone-labels', 'curb-labels', 'van-labels']);
const OURS = new Set(['zones', 'zone-points', 'links', 'moves', 'trails', 'vans', 'curbs', 'selected', 'vans-text', 'zone-points-text', 'curbs-text']);
export type Tiles = 'loading' | 'ok' | 'slow' | 'failed';

// light is concrete and white roads. dark is not the light map flipped: the ground goes charcoal,
// roads a step lighter so the street pattern still reads, labels dimmed, and our marks
// (ink, the red, the magenta) are the lifted dark-mode versions from globals.css.
type Pal = typeof LIGHT;
const LIGHT = {
  name: 'l', bg: '#e4e0d8', water: '#c3d2d9', park: '#d9dfcd', building: '#e0dcd4', buildingEdge: '#dad5cc', land: '#e1ddd4',
  casing: '#bdb6aa', rail: '#aaa397', road: '#ffffff', path: '#f4f2ee', place: '#3c4046', text: '#4b4f55', halo: '#f4f2ee',
  ink: '#1e2023', onInk: '#fffdf9', conflict: '#b9412a', found: '#a8186f', panel: '#fffdf9', line: '#cec6b9', ink3: '#686c73',
  kerb: '#e9b730', link: '#6a6f77', labelHalo: '#ffffff', shadow: 'rgba(40,30,15,0.28)',
  free: '#2e7a4c', busy: '#b07a08', onTone: '#ffffff', move: '#2563c9',
};
const DARK: Pal = {
  name: 'd', bg: '#17191c', water: '#18252c', park: '#1b221d', building: '#1c1e21', buildingEdge: '#212327', land: '#1a1c1f',
  casing: '#111214', rail: '#383b40', road: '#2f3238', path: '#25282d', place: '#c9c5bd', text: '#a19d96', halo: '#17191c',
  ink: '#eeebe5', onInk: '#17191c', conflict: '#f07a60', found: '#e870b6', panel: '#1d1f22', line: '#474b51', ink3: '#9d9991',
  kerb: '#e9b730', link: '#9d9991', labelHalo: '#141517', shadow: 'rgba(0,0,0,0.6)',
  free: '#6cc58f', busy: '#e0a03c', onTone: '#17191c', move: '#7aa7ff',
};

// what we change on the base map, per layer. used when the style first loads and again when the appearance flips
function baseLook(l: { id: string; type: string }, p: Pal): { paint?: Record<string, unknown>; hide?: boolean } {
  const id = l.id;
  if (l.type === 'background') return { paint: { 'background-color': p.bg } };
  if (l.type === 'fill') {
    if (/water/.test(id)) return { paint: { 'fill-color': p.water } };
    if (/park|wood|grass/.test(id)) return { paint: { 'fill-color': p.park } };
    if (/building/.test(id)) return { paint: { 'fill-color': p.building, 'fill-outline-color': p.buildingEdge } };
    if (/residential|landuse/.test(id)) return { paint: { 'fill-color': p.land } };
    return {};
  }
  if (l.type === 'line') {
    if (/boundary|admin/.test(id)) return { hide: true };
    if (/casing/.test(id)) return { paint: { 'line-color': p.casing } };
    if (/rail/.test(id)) return { paint: { 'line-color': p.rail } };
    if (/water/.test(id)) return { paint: { 'line-color': p.water } };
    if (/highway|road|street|minor|major|motorway|path/.test(id)) return { paint: { 'line-color': /path/.test(id) ? p.path : p.road } };
    return {};
  }
  if (l.type === 'symbol') {
    if (/poi|transit|aeroway/.test(id)) return { hide: true };
    return { paint: { 'text-color': /place/.test(id) ? p.place : p.text, 'text-halo-color': p.halo, 'text-halo-width': 1.5 } };
  }
  return {};
}

// positron is already quiet. this makes roads read as roads, labels dark enough to read,
// and drops the shop and bus stop icons we don't need.
async function streetStyle(p: Pal): Promise<{ style: maplibregl.StyleSpecification; ok: boolean }> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const style = (await fetch(BASE_STYLE, { signal: ctrl.signal }).then((r) => r.json())) as maplibregl.StyleSpecification;
    clearTimeout(t);
    style.glyphs = glyphs();
    for (const l of style.layers) {
      const look = baseLook(l, p);
      const ll = l as { layout?: Record<string, unknown>; paint?: Record<string, unknown> };
      if (look.hide) (ll.layout ??= {}).visibility = 'none';
      if (look.paint) Object.assign((ll.paint ??= {}), look.paint);
    }
    return { style, ok: true };
  } catch {
    return { style: fallback(p), ok: false }; // no streets, our own layers still work
  }
}

// our own layers' colours, so the appearance can flip without rebuilding the map
function ourPaint(p: Pal): Record<string, Record<string, unknown>> {
  return {
    'zone-fill': { 'fill-color': ['case', ['get', 'over'], p.conflict, p.ink] },
    'zone-line': { 'line-color': ['case', ['get', 'over'], p.conflict, p.ink] },
    trails: { 'line-color': p.move },
    links: { 'line-color': ['case', ['get', 'conflict'], p.conflict, p.move] },
    'moves-casing': { 'line-color': p.labelHalo },
    moves: { 'line-color': p.ink },
    'moves-sent': { 'line-color': p.ink },
    'move-ends': { 'circle-color': p.panel, 'circle-stroke-color': p.ink },
    selected: { 'circle-color': p.panel, 'circle-stroke-color': p.ink },
    'curb-labels': { 'text-color': p.found, 'text-halo-color': p.labelHalo },
    'van-labels': { 'text-color': ['match', ['get', 'tone'], 'c', p.conflict, 'm', p.move, p.ink3], 'text-halo-color': p.labelHalo },
  };
}

// ---- icons, drawn on a canvas at 2x ----

// labels read from their own copy of the data. if the label font can't load, maplibre drops
// every layer on that source, so keeping them apart means the vans and bays still draw.
const LABELLED = ['vans', 'zone-points', 'curbs'];
function put(m: MLMap, name: string, data: GeoJSON.FeatureCollection) {
  (m.getSource(name) as GeoJSONSource | undefined)?.setData(data);
  (m.getSource(`${name}-text`) as GeoJSONSource | undefined)?.setData(data);
}

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const k = 2;
  const el = document.createElement('canvas');
  el.width = Math.ceil(w * k); el.height = Math.ceil(h * k);
  const c = el.getContext('2d')!;
  c.scale(k, k);
  draw(c);
  return { width: el.width, height: el.height, data: new Uint8Array(c.getImageData(0, 0, el.width, el.height).data.buffer) };
}

// a van on the map: lucide's van inside a puck with a soft shadow, like a map pin you can trust.
// round = moving (a lucide chevron outside shows which way, its own layer so the van never spins),
// rounded square = stopped. colour by meaning: blue = on its way, grey = stopped outside a zone, red = may wait.
function vanIcon(p: Pal, shape: 'circle' | 'square', conflict: boolean) {
  const S = 34;
  return canvas(S, S, (c) => {
    const m = S / 2;
    const body = (r: number) => { c.beginPath(); if (shape === 'circle') c.arc(m, m, r, 0, Math.PI * 2); else c.roundRect(m - r, m - r, r * 2, r * 2, r * 0.25); };
    c.shadowColor = p.shadow; c.shadowBlur = 5; c.shadowOffsetY = 1.5;
    body(12); c.fillStyle = p.panel; c.fill();
    c.shadowColor = 'transparent';
    if (conflict) { body(14.5); c.strokeStyle = p.conflict; c.lineWidth = 2; c.stroke(); }
    body(10); c.fillStyle = conflict ? p.conflict : shape === 'circle' ? p.move : p.ink3; c.fill();
    strokeIcon(c, VAN, m - 6.5, m - 6.5, 13, '#ffffff', 2.4);
  });
}

function headingIcon(p: Pal, conflict: boolean) {
  const S = 44;
  return canvas(S, S, (c) => {
    strokeIcon(c, CHEVRON, S / 2 - 6, -1.5, 12, p.labelHalo, 6);
    strokeIcon(c, CHEVRON, S / 2 - 6, -1.5, 12, conflict ? p.conflict : p.move, 3);
  });
}

function curbIcon(p: Pal) {
  return canvas(24, 24, (c) => {
    strokeIcon(c, CURB, 1, 1, 22, p.labelHalo, 6);
    strokeIcon(c, CURB, 1, 1, 22, p.found, 2.4);
  });
}

function addIcons(m: MLMap, p: Pal) {
  const icons: [string, ReturnType<typeof canvas>][] = [
    ['van-moving', vanIcon(p, 'circle', false)], ['van-stopped', vanIcon(p, 'square', false)],
    ['van-moving-conflict', vanIcon(p, 'circle', true)], ['van-stopped-conflict', vanIcon(p, 'square', true)],
    ['van-heading', headingIcon(p, false)], ['van-heading-conflict', headingIcon(p, true)], ['curb', curbIcon(p)],
  ];
  for (const [id, img] of icons) { if (m.hasImage(id)) m.updateImage(id, img); else m.addImage(id, img, { pixelRatio: 2 }); }
}

// a zone on the map: a parking "P" square on the spot, coloured by status, with a label beside it that says it
// in words: the zone's name, then "1 of 2 bays free" / "Full" / "3 vans may wait". same words as the panel.
// the label goes left or right of the P, away from the nearest other zone, so two close zones don't cover each other.
const TONE = (p: Pal, t: Tone) => (t === 'free' ? p.free : t === 'full' ? p.busy : p.conflict);
let FAMILY = 'system-ui, sans-serif';
const PIN = 20;
// the P that sits on the zone itself. always drawn
function zonePin(p: Pal, tone: Tone, picked: boolean) {
  const S = PIN, R = S + 6;
  return canvas(R, R, (c) => {
    c.shadowColor = p.shadow; c.shadowBlur = 4; c.shadowOffsetY = 1;
    c.fillStyle = picked ? p.ink : p.panel; c.beginPath(); c.roundRect(1, 1, R - 2, R - 2, 8); c.fill();
    c.shadowColor = 'transparent';
    c.fillStyle = TONE(p, tone); c.beginPath(); c.roundRect(3, 3, S, S, 6); c.fill();
    c.fillStyle = p.onTone; c.font = `800 13px ${FAMILY}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('P', R / 2, R / 2 + 0.5);
  });
}
// the words beside it: name, then status. dropped by the map when it would cover another zone's words
function zoneLabel(p: Pal, name: string, tone: Tone, headline: string, picked: boolean) {
  const PX = 9, H = 38;
  const m = document.createElement('canvas').getContext('2d')!;
  m.font = `700 12.5px ${FAMILY}`; const w1 = m.measureText(name).width;
  m.font = `600 12px ${FAMILY}`; const w2 = m.measureText(headline).width;
  const W = Math.ceil(Math.max(w1, w2)) + PX * 2 + 4, HH = H + 4;
  return canvas(W, HH, (c) => {
    c.shadowColor = p.shadow; c.shadowBlur = 5; c.shadowOffsetY = 1.5;
    c.fillStyle = p.panel; c.beginPath(); c.roundRect(2, 2, W - 4, H, 9); c.fill();
    c.shadowColor = 'transparent';
    c.strokeStyle = picked ? p.ink : tone === 'wait' ? p.conflict : p.line; c.lineWidth = picked ? 2 : 1; c.stroke();
    c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.fillStyle = p.ink; c.font = `700 12.5px ${FAMILY}`; c.fillText(name, 2 + PX, 18);
    c.fillStyle = tone === 'free' ? p.ink3 : TONE(p, tone); c.font = `600 12px ${FAMILY}`; c.fillText(headline, 2 + PX, 33);
  });
}

function circle(lon: number, lat: number, radiusM: number, steps = 48): [number, number][] {
  const pts: [number, number][] = [];
  const dLat = radiusM / 111320;
  const dLon = radiusM / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    pts.push([lon + Math.cos(a) * dLon, lat + Math.sin(a) * dLat]);
  }
  return pts;
}

type FC = GeoJSON.FeatureCollection;
const fc = (features: GeoJSON.Feature[]): FC => ({ type: 'FeatureCollection', features });
const pt = (lon: number, lat: number, properties: Record<string, unknown>): GeoJSON.Feature => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [lon, lat] } });

// which way a van is going, from its last two gps points that actually differ. null if we can't tell
function bearing(tr?: [number, number][]) {
  if (!tr || tr.length < 2) return null;
  const b = tr[tr.length - 1];
  for (let i = tr.length - 2; i >= 0; i--) {
    const a = tr[i];
    const dx = (b[0] - a[0]) * Math.cos((b[1] * Math.PI) / 180), dy = b[1] - a[1];
    if (Math.hypot(dx, dy) > 0.00003) return (Math.atan2(dx, dy) * 180) / Math.PI;
  }
  return null;
}

const EMPTY = new Set<string>();
const GLIDE_MS = 1800; // gps points come every ~2 s, so a van glides to the next one instead of jumping
const TRAIL = 8;
const FONT = ['Noto Sans Bold'];
// a glide follows the streets between two gps points (path is [lon, lat], from -> to), so a van
// turning a corner goes round it instead of cutting across the block
type Glide = { from: [number, number]; to: [number, number]; t0: number; path: [number, number][]; len: number };
type LL = [number, number];
const toLL = (p: [number, number]): LL => [p[1], p[0]];
// streets from a map point [lon, lat] to a zone or another point, as [lon, lat]
const streets = (a: LL, b: LL): LL[] => route({ lat: a[1], lon: a[0] }, { lat: b[1], lon: b[0] }).map(toLL);
const metres = (pts: LL[]) => pathLen(pts.map(toLL));

export function StreetMap({ state, selected, onSelect, focus = null, sent = EMPTY, dark = false }: {
  state: State; selected: Selection; onSelect: (s: Selection) => void; focus?: string | null; sent?: Set<string>; dark?: boolean;
}) {
  const pal = useRef<Pal>(dark ? DARK : LIGHT);
  pal.current = dark ? DARK : LIGHT;
  // the decision open in the panel gets the strong move line; a sent command's line goes solid
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const sentRef = useRef(sent);
  sentRef.current = sent;
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const ready = useRef(false);
  const framed = useRef(false);
  const latest = useRef(state);
  latest.current = state;
  const sel = useRef(selected);
  sel.current = selected;
  const pick = useRef(onSelect);
  pick.current = onSelect;
  const glide = useRef(new Map<string, Glide>());
  // the street route from each van's latest gps point to where it's going, worked out once per point, not per frame
  const ahead = useRef(new Map<string, { key: string; path: LL[] }>());
  const trails = useRef(new Map<string, [number, number][]>());
  const raf = useRef<number | null>(null);
  const [tiles, setTiles] = useState<Tiles>('loading');
  const shownPal = useRef<Pal | null>(null);

  // the appearance flipped: recolour the base map and our layers in place, redraw the marker images.
  // zone strips carry the palette in their image name, so new ones are drawn on demand.
  useEffect(() => {
    const m = map.current;
    const p = dark ? DARK : LIGHT;
    if (!m || !ready.current || shownPal.current === p) return;
    shownPal.current = p;
    for (const l of m.getStyle().layers) {
      if (OURS_LAYERS.has(l.id)) continue;
      const look = baseLook(l, p);
      if (look.hide) m.setLayoutProperty(l.id, 'visibility', 'none');
      for (const [k, v] of Object.entries(look.paint ?? {})) m.setPaintProperty(l.id, k, v);
    }
    for (const [id, props] of Object.entries(ourPaint(p))) if (m.getLayer(id)) for (const [k, v] of Object.entries(props)) m.setPaintProperty(id, k, v);
    addIcons(m, p);
    drawStatic(m, latest.current, sel.current, p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark]);

  useEffect(() => {
    if (!el.current) return;
    let dead = false;
    let m: MLMap | null = null;
    let slow: ReturnType<typeof setTimeout> | undefined;
    streetStyle(pal.current).then(({ style, ok }) => {
      if (dead || !el.current) return;
      if (!ok) setTiles('failed');
      m = new maplibregl.Map({ container: el.current, style, center: CENTER, zoom: 14.6, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
      m.touchZoomRotate.disableRotation();
      const mm = m;
      // the street tiles: say so when they're slow or fail, the map is never just a blank
      if (ok) {
        let bad = 0, good = false;
        slow = setTimeout(() => { if (!dead && !good) setTiles(bad ? 'failed' : 'slow'); }, 8000);
        mm.on('error', (e) => { const src = (e as { sourceId?: string }).sourceId; if (src && !OURS.has(src)) { bad++; if (bad >= 3) setTiles('failed'); } });
        mm.on('sourcedata', (e) => { if (!OURS.has(e.sourceId) && e.isSourceLoaded && e.tile && !bad) { good = true; setTiles('ok'); } });
        mm.on('idle', () => { if (!bad) { good = true; setTiles('ok'); } });
      }
      // style.load, not load: load waits for basemap tiles, and our layers shouldn't depend on them
      mm.once('style.load', () => {
        const P = pal.current;
        shownPal.current = P;
        addIcons(mm, P);
        FAMILY = `${getComputedStyle(document.body).fontFamily || 'system-ui'}, system-ui, sans-serif`;

        for (const s of ['zones', 'zone-points', 'links', 'moves', 'trails', 'vans', 'curbs', 'selected', ...LABELLED.map((l) => `${l}-text`)]) mm.addSource(s, { type: 'geojson', data: fc([]) });

        mm.addLayer({ id: 'zone-fill', type: 'fill', source: 'zones', paint: { 'fill-color': ['case', ['get', 'over'], P.conflict, P.ink], 'fill-opacity': 0 } }); // the strip is the zone now; the fill stays only so the area can be tapped
        mm.addLayer({ id: 'zone-line', type: 'line', source: 'zones', paint: { 'line-color': ['case', ['get', 'over'], P.conflict, P.ink], 'line-width': 2, 'line-opacity': ['case', ['get', 'selected'], 0.9, 0] } });
        mm.addLayer({ id: 'trails', type: 'line', source: 'trails', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': P.move, 'line-width': 2.5, 'line-opacity': 0.25 } });
        mm.addLayer({ id: 'links', type: 'line', source: 'links', layout: { 'line-cap': 'round' },
          // where each van is heading, in its own colour: blue on its way, red when it may wait. the van that's picked
          // or open in the panel is drawn strong, the rest stay faint so the map doesn't turn into a web of lines
          paint: { 'line-color': ['case', ['get', 'conflict'], P.conflict, P.move], 'line-width': ['case', ['get', 'conflict'], 3, ['get', 'hi'], 3, 2], 'line-opacity': ['case', ['get', 'conflict'], 0.95, ['get', 'hi'], 0.9, 0.38], 'line-dasharray': [1.6, 1.4] } });
        // the suggested move: where the van that won't fit should go instead, drawn like a painted lane line
        mm.addLayer({ id: 'moves-casing', type: 'line', source: 'moves', layout: { 'line-cap': 'butt' }, paint: { 'line-color': P.labelHalo, 'line-width': 6, 'line-opacity': ['case', ['any', ['get', 'focus'], ['get', 'sent']], 1, 0.5] } });
        mm.addLayer({ id: 'moves', type: 'line', source: 'moves', filter: ['!', ['get', 'sent']], layout: { 'line-cap': 'butt' }, paint: { 'line-color': P.ink, 'line-width': ['case', ['get', 'focus'], 3.5, 2.5], 'line-opacity': ['case', ['get', 'focus'], 1, 0.45], 'line-dasharray': [1.2, 0.8] } });
        mm.addLayer({ id: 'moves-sent', type: 'line', source: 'moves', filter: ['all', ['get', 'sent'], ['==', ['geometry-type'], 'LineString']], layout: { 'line-cap': 'round' }, paint: { 'line-color': P.ink, 'line-width': 3.5 } });
        mm.addLayer({ id: 'move-ends', type: 'circle', source: 'moves', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': ['case', ['get', 'focus'], 6, 4.5], 'circle-color': P.panel, 'circle-stroke-color': P.ink, 'circle-stroke-width': 2.5 } });
        mm.addLayer({ id: 'selected', type: 'circle', source: 'selected', paint: { 'circle-radius': 18, 'circle-color': P.panel, 'circle-opacity': 0.7, 'circle-stroke-color': P.ink, 'circle-stroke-width': 2 } });
        // zone labels sit under the vans, so a van driving past is never hidden
        mm.addLayer({ id: 'zone-labels', type: 'symbol', source: 'zone-points',
          layout: { 'icon-image': ['get', 'label'], 'icon-anchor': ['get', 'anchor'], 'icon-offset': ['get', 'off'], 'symbol-sort-key': ['get', 'rank'], 'icon-padding': 1 } });
        mm.addLayer({ id: 'zone-bays', type: 'symbol', source: 'zone-points',
          layout: { 'icon-image': ['get', 'pin'], 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
        mm.addLayer({ id: 'curbs', type: 'symbol', source: 'curbs', layout: { 'icon-image': 'curb', 'icon-allow-overlap': true } });
        mm.addLayer({ id: 'van-heading', type: 'symbol', source: 'vans', filter: ['has', 'bearing'],
          layout: { 'icon-image': ['case', ['get', 'conflict'], 'van-heading-conflict', 'van-heading'], 'icon-rotate': ['get', 'bearing'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
        mm.addLayer({ id: 'vans', type: 'symbol', source: 'vans',
          layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['get', 'rank'] } });
        mm.addLayer({ id: 'curb-labels', type: 'symbol', source: 'curbs-text',
          layout: { 'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': 12, 'text-anchor': 'left', 'text-offset': [1, 0] },
          paint: { 'text-color': P.found, 'text-halo-color': P.labelHalo, 'text-halo-width': 2 } });
        mm.addLayer({ id: 'van-labels', type: 'symbol', source: 'vans-text',
          layout: { 'symbol-sort-key': ['-', 0, ['get', 'rank']], 'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': 12, 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 1.35 },
          paint: { 'text-color': ['match', ['get', 'tone'], 'c', P.conflict, 'm', P.move, P.ink3], 'text-halo-color': P.labelHalo, 'text-halo-width': 2 } });
        // final order: van names, then zone labels (so a zone's words win over a van's number), then the vans on top
        mm.moveLayer('van-heading'); mm.moveLayer('vans');
        mm.moveLayer('zone-labels', 'van-heading'); mm.moveLayer('zone-bays', 'van-heading');

        const click = (kind: 'van' | 'zone' | 'curb') => (e: MapLayerMouseEvent) => {
          const id = e.features?.[0]?.properties?.id;
          if (id) pick.current({ kind, id: String(id) });
        };
        // vans sit on top, so a tap on a van inside a zone picks the van
        mm.on('click', (e) => {
          const hit = mm.queryRenderedFeatures(e.point, { layers: ['vans', 'curbs', 'zone-bays', 'zone-labels', 'zone-fill'] })[0];
          if (!hit) return;
          const kind = hit.layer.id === 'vans' ? 'van' : hit.layer.id === 'curbs' ? 'curb' : 'zone';
          click(kind)({ ...e, features: [hit] } as unknown as MapLayerMouseEvent);
        });
        for (const l of ['vans', 'zone-fill', 'zone-bays', 'zone-labels', 'curbs']) {
          mm.on('mouseenter', l, () => { mm.getCanvas().style.cursor = 'pointer'; });
          mm.on('mouseleave', l, () => { mm.getCanvas().style.cursor = ''; });
        }

        ready.current = true;
        // labels pick their side from where the zone is on screen, so look again after a pan or zoom
        mm.on('moveend', () => drawStatic(mm, latest.current, sel.current, pal.current));
        drawStatic(mm, latest.current, sel.current, pal.current);
        retarget(latest.current);
        frameAll(mm);
      });
      map.current = mm;
      // the phone layout changes the map's height after it mounts (sections above it fill in)
      const ro = new ResizeObserver(() => { mm.resize(); if (ready.current) frameAll(mm); });
      if (el.current) ro.observe(el.current);
      mm.once('remove', () => ro.disconnect());
    });
    return () => { dead = true; clearTimeout(slow); if (raf.current) cancelAnimationFrame(raf.current); m?.remove(); map.current = null; ready.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function frameAll(m: MLMap) {
    const st = latest.current;
    if (framed.current || !Object.keys(st.zones).length || !el.current?.clientWidth) return; // a hidden map (phone, other tab) frames when it's shown
    framed.current = true;
    const b = new maplibregl.LngLatBounds();
    Object.values(st.zones).forEach((z) => b.extend([z.lon, z.lat]));
    Object.values(st.spots).forEach((s) => b.extend([s.lon, s.lat]));
    Object.values(st.vans).forEach((v) => { if (typeof v.lat === 'number') b.extend([v.lon, v.lat]); });
    const w = el.current?.clientWidth ?? 1000, small = w < 640;
    m.fitBounds(b, { padding: small ? { top: 80, bottom: 90, left: 40, right: 60 } : { top: 100, bottom: 90, left: 190, right: 200 }, maxZoom: 15.8, duration: 0 });
  }

  // new gps points: start a glide from wherever each van is drawn right now
  function retarget(st: State) {
    const now = performance.now();
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const v of Object.values(st.vans)) {
      if (typeof v.lat !== 'number') continue;
      const to: [number, number] = [v.lon, v.lat];
      const g = glide.current.get(v.vehicleId);
      if (g && g.to[0] === to[0] && g.to[1] === to[1]) continue;
      const from = g && !still ? at(g, now) : to;
      // a short hop goes along the streets; a long jump (first point, the van was gone a while) is drawn straight
      let path: LL[] = [from, to];
      if (g && !still && !isStopped(v)) {
        const road = streets(from, to);
        const crow = metres([from, to]), len = metres(road);
        if (crow > 2 && len < crow * 3 + 40 && len < 600) path = road;
      }
      glide.current.set(v.vehicleId, { from, to, t0: now, path, len: metres(path) });
      const tr = trails.current.get(v.vehicleId) ?? [];
      tr.push(...path.slice(1));
      while (tr.length > TRAIL * 6) tr.shift();
      trails.current.set(v.vehicleId, tr);
    }
    for (const id of glide.current.keys()) if (!st.vans[id]) { glide.current.delete(id); trails.current.delete(id); ahead.current.delete(id); }
    if (raf.current == null) raf.current = requestAnimationFrame(frame);
  }

  function frame() {
    raf.current = null;
    const m = map.current;
    if (!m || !ready.current) return;
    const now = performance.now();
    drawVans(m, latest.current, sel.current, now);
    if ([...glide.current.values()].some((g) => now - g.t0 < GLIDE_MS)) raf.current = requestAnimationFrame(frame);
  }

  // the street route from where a van is drawn to a zone: worked out from its latest gps point and cached,
  // then the drawn position is joined on the front. skips the bit of road the van has already passed
  function roadFrom(id: string, p: LL, dest: LL, kind = 'link'): GeoJSON.Position[] {
    const g = glide.current.get(id);
    const start = g?.to ?? p;
    const key = `${kind}:${start[0]},${start[1]}>${dest[0]},${dest[1]}`;
    const k = `${kind}:${id}`;
    let r = ahead.current.get(k);
    if (!r || r.key !== key) { r = { key, path: streets(start, dest) }; ahead.current.set(k, r); }
    const left = g ? glideLeft(g, performance.now()) : [];
    return [p, ...left, ...r.path.slice(1)];
  }

  function drawVans(m: MLMap, st: State, s: Selection, now: number) {
    const pos = new Map<string, [number, number]>();
    for (const [id, g] of glide.current) pos.set(id, at(g, now));
    const vans: GeoJSON.Feature[] = [];
    const links: GeoJSON.Feature[] = [];
    for (const v of Object.values(st.vans)) {
      const p = pos.get(v.vehicleId);
      if (!p) continue;
      const conflict = !!st.clashes[v.vehicleId];
      const stopped = isStopped(v);
      // a van parked in a zone is already a solid bay on that zone's badge. drawing it again
      // on top is what made the busy corners unreadable, so it only shows when picked.
      const inBay = stopped && !!v.zoneId && !conflict && !(s?.kind === 'van' && s.id === v.vehicleId);
      const b = stopped ? null : bearing(trails.current.get(v.vehicleId));
      if (!inBay) vans.push(pt(p[0], p[1], {
        id: v.vehicleId, label: v.vehicleId.replace('VAN-', ''), conflict, tone: conflict ? 'c' : stopped ? 's' : 'm', ...(b == null ? {} : { bearing: b }),
        icon: `van-${stopped ? 'stopped' : 'moving'}${conflict ? '-conflict' : ''}`,
        rank: conflict ? 2 : stopped ? 0 : 1, // higher draws on top: a van that may wait is never hidden under another
      }));
      const z = v.heading ? st.zones[v.heading] : null;
      if (z && v.zoneId !== z.zoneId) {
        const hi = (s?.kind === 'van' && s.id === v.vehicleId) || focusRef.current === v.vehicleId;
        links.push({ type: 'Feature', properties: { conflict: st.clashes[v.vehicleId]?.zoneId === z.zoneId, hi }, geometry: { type: 'LineString', coordinates: roadFrom(v.vehicleId, p, [z.lon, z.lat]) } });
      }
    }
    put(m, 'vans', fc(vans));
    const moves: GeoJSON.Feature[] = [];
    for (const c of Object.values(st.clashes)) {
      const p = pos.get(c.vehicleId);
      const to = c.to ? st.zones[c.to.stopId] : null;
      if (!p || !to || c.action === 'hold') continue;
      const props = { focus: focusRef.current === c.vehicleId, sent: sentRef.current.has(c.vehicleId) };
      moves.push({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: roadFrom(c.vehicleId, p, [to.lon, to.lat], 'move') } });
      moves.push(pt(to.lon, to.lat, props));
    }
    (m.getSource('moves') as GeoJSONSource | undefined)?.setData(fc(moves));
    (m.getSource('links') as GeoJSONSource | undefined)?.setData(fc(links));

    const tails: GeoJSON.Feature[] = [];
    for (const [id, tr] of trails.current) {
      const p = pos.get(id);
      const line = p ? [...tr.slice(0, -1), p] : tr;
      if (line.length > 1) tails.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } });
    }
    (m.getSource('trails') as GeoJSONSource | undefined)?.setData(fc(tails));

    const sp = s?.kind === 'van' ? pos.get(s.id) : s?.kind === 'curb' && st.spots[s.id] ? [st.spots[s.id].lon, st.spots[s.id].lat] as [number, number] : null;
    (m.getSource('selected') as GeoJSONSource | undefined)?.setData(fc(sp ? [pt(sp[0], sp[1], {})] : []));
  }

  useEffect(() => {
    const m = map.current;
    if (!m || !ready.current) return;
    drawStatic(m, state, selected, pal.current);
    retarget(state);
    drawVans(m, state, selected, performance.now());
    frameAll(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, selected, focus, sent]);

  // something picked in a list: bring it into view
  useEffect(() => {
    const m = map.current;
    if (!m || !selected) return;
    const st = latest.current;
    const where = selected.kind === 'van' ? st.vans[selected.id] : selected.kind === 'zone' ? st.zones[selected.id] : st.spots[selected.id];
    if (!where) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    m.easeTo({ center: [where.lon, where.lat], zoom: Math.max(m.getZoom(), 15.4), duration: still ? 0 : 600 });
  }, [selected]);

  return (
    <div className="absolute inset-0 bg-ground">
      {/* maplibre sets position: relative on this one, so it gets its own wrapper */}
      <div ref={el} className="h-full w-full" role="region" aria-label="Street map. Every vehicle, loading zone and discovered curb on it is also listed in the panel." />
      <Legend />
      <TileNote tiles={tiles} />
    </div>
  );
}

// always on the map, so nobody has to open the key to read it. same colours as the marks
function Legend() {
  const item = 'flex items-center gap-1.5';
  return (
    <ul aria-label="Map colours" className="lift pointer-events-none absolute bottom-8 left-3 z-10 flex max-w-[calc(100%-72px)] flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line bg-panel/95 px-3 py-2 text-[11.5px] text-ink-2">
      <li className={item}><span aria-hidden className="size-2.5 shrink-0 rounded-full bg-move" />Van on its way</li>
      <li className={item}><span aria-hidden className="size-2.5 shrink-0 rounded-full bg-conflict" />May wait</li>
      <li className={item}><span aria-hidden className="h-0 w-4 shrink-0 border-t-[2.5px] border-dashed border-move" />Where it is heading</li>
      <li className={item}><span aria-hidden className="h-0 w-4 shrink-0 border-t-[3px] border-dotted border-ink" />Suggested reroute</li>
      <li className={item}><span aria-hidden className="size-2.5 shrink-0 rounded-[3px] bg-free" />Zone, colour = bays free</li>
      <li className={item}><span aria-hidden className="size-2.5 shrink-0 rounded-full border-2 border-found" />Curb: vans keep stopping, no zone</li>
    </ul>
  );
}

function TileNote({ tiles }: { tiles: Tiles }) {
  if (tiles === 'ok') return null;
  const text = tiles === 'loading' ? 'Loading street map…'
    : tiles === 'slow' ? 'Street map is slow to load. Zones, vans and curbs are already at their GPS positions.'
    : 'Street map didn’t load (tile server blocked or offline). Zones, vans and curbs are at their real GPS positions, roads aren’t shown.';
  return (
    <p role="status" className={`lift pointer-events-none absolute bottom-24 left-3 z-10 max-w-[360px] rounded-xl border border-line px-3.5 py-2.5 text-xs max-sm:right-14 ${tiles === 'failed' ? 'bg-panel text-ink' : 'bg-panel/95 text-ink-2'}`}>
      {text}
    </p>
  );
}

// where along its street path a van is drawn at this moment
function at(g: Glide, now: number): LL {
  const k = Math.min(1, (now - g.t0) / GLIDE_MS);
  if (k >= 1 || g.len < 0.5) return k >= 1 ? g.to : g.from;
  let left = g.len * k;
  for (let i = 1; i < g.path.length; i++) {
    const a = g.path[i - 1], b = g.path[i];
    const d = metres([a, b]);
    if (left <= d) { const f = d ? left / d : 0; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; }
    left -= d;
  }
  return g.to;
}

// the corners of the glide path the van hasn't reached yet (so a line drawn from it stays on the street)
function glideLeft(g: Glide, now: number): LL[] {
  let left = g.len * Math.min(1, (now - g.t0) / GLIDE_MS);
  for (let i = 1; i < g.path.length; i++) {
    left -= metres([g.path[i - 1], g.path[i]]);
    if (left < 0) return g.path.slice(i, -1);
  }
  return [];
}

function drawStatic(m: MLMap, st: State, s: Selection, p: Pal) {
  const zones = Object.values(st.zones);
  const red = new Set(Object.values(st.clashes).map((c) => c.zoneId));
  (m.getSource('zones') as GeoJSONSource | undefined)?.setData(fc(zones.map((z) => ({
    type: 'Feature',
    properties: { id: z.zoneId, over: red.has(z.zoneId), selected: s?.kind === 'zone' && s.id === z.zoneId },
    geometry: { type: 'Polygon', coordinates: [circle(z.lon, z.lat, Math.max(z.radiusM, 40))] },
  }))));
  put(m, 'zone-points', fc(zones.map((z) => {
    // the label goes on the side away from the nearest other zone (east-west), right by default
    const near = zones.filter((o) => o !== z).sort((a, b) => Math.hypot(a.lon - z.lon, a.lat - z.lat) - Math.hypot(b.lon - z.lon, b.lat - z.lat))[0];
    // and near the right edge of the screen it goes left, so it isn't cut off
    const x = m.project([z.lon, z.lat]).x, w = m.getContainer().clientWidth;
    const side: 'left' | 'right' = x > w - 170 || (near && Math.hypot(near.lon - z.lon, near.lat - z.lat) < 0.006 && near.lon > z.lon && x > 170) ? 'left' : 'right';
    const st8 = zoneStatus(stripFor(st, z.zoneId));
    const picked = s?.kind === 'zone' && s.id === z.zoneId;
    const pin = `zpin-${p.name}-${st8.tone}-${picked ? 1 : 0}`;
    const label = `zlabel-${p.name}-${picked ? 1 : 0}-${st8.tone}-${z.name}-${st8.headline}`;
    if (!m.hasImage(pin)) m.addImage(pin, zonePin(p, st8.tone, picked), { pixelRatio: 2 });
    if (!m.hasImage(label)) m.addImage(label, zoneLabel(p, z.name, st8.tone, st8.headline, picked), { pixelRatio: 2 });
    const off = PIN / 2 + 6;
    const rank = st8.tone === 'wait' ? 0 : st8.tone === 'full' ? 1 : 2;
    return pt(z.lon, z.lat, { id: z.zoneId, name: z.name, over: red.has(z.zoneId), pin, label, rank, anchor: side === 'right' ? 'left' : 'right', off: [side === 'right' ? off : -off, 0] });
  })));
  put(m, 'curbs', fc(curbs(st).map((c) =>
    pt(c.spot.lon, c.spot.lat, { id: c.spot.spotId, label: `Curb ${c.n}` }))));
}
