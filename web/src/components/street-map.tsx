'use client';
// the street. everything is drawn as maplibre layers (not html markers) so labels can't pile on
// top of each other: maplibre drops a label that would collide and keeps the icon.
//   zones: a ring on the street, their bays above it, their name below
//   vans: lucide van on a round puck = moving (a chevron shows which way), rounded square = stopped outside a zone, red = predicted conflict.
//         vans parked in a zone are the solid bays on its badge, not a second icon
//   lines: grey dashed = where a van is heading, red dashed = heading into a conflict,
//          heavy ink dashes with a white edge = the suggested move to another zone
//   discovered curbs: lucide map pin with a plus, magenta
// the map follows the appearance setting: two palettes below, never an inversion
import maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap, MapLayerMouseEvent } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { stripFor, type Strip } from './curb-strip';
import { CHEVRON, CURB, strokeIcon, VAN } from './lucide-canvas';
import type { State } from '@/lib/store';
import { curbs, isStopped, type Selection } from '@/lib/derive';

const CENTER: [number, number] = [77.6035, 12.9785];
const BASE_STYLE = 'https://tiles.openfreemap.org/styles/positron';
// label fonts ship with the app (web/public/glyphs), so labels don't depend on the tile host
const glyphs = () => `${window.location.origin}/glyphs/{fontstack}/{range}.pbf`;
const fallback = (p: Pal): maplibregl.StyleSpecification => ({ version: 8, sources: {}, glyphs: glyphs(), layers: [{ id: 'bg', type: 'background', paint: { 'background-color': p.bg } }] });
const OURS_LAYERS = new Set(['zone-fill', 'zone-line', 'trails', 'links', 'moves-casing', 'moves', 'moves-sent', 'move-ends', 'selected', 'curbs', 'van-heading', 'vans', 'zone-bays', 'curb-labels', 'van-labels', 'zone-names']);
const OURS = new Set(['zones', 'zone-points', 'links', 'moves', 'trails', 'vans', 'curbs', 'selected', 'vans-text', 'zone-points-text', 'curbs-text']);
export type Tiles = 'loading' | 'ok' | 'slow' | 'failed';

// light is concrete and white roads. dark is not the light map flipped: the ground goes charcoal,
// roads a step lighter so the street pattern still reads, labels dimmed, and our marks
// (ink, the red, the magenta) are the lifted dark-mode versions from globals.css.
type Pal = typeof LIGHT;
const LIGHT = {
  name: 'l', bg: '#e4e0d8', water: '#c3d2d9', park: '#d9dfcd', building: '#d8d3ca', buildingEdge: '#cbc5ba', land: '#e1ddd4',
  casing: '#bdb6aa', rail: '#aaa397', road: '#ffffff', path: '#f4f2ee', place: '#3c4046', text: '#4b4f55', halo: '#f4f2ee',
  ink: '#1e2023', onInk: '#fffdf9', conflict: '#b9412a', found: '#a8186f', panel: '#fffdf9', line: '#cec6b9', ink3: '#686c73',
  kerb: '#e9b730', link: '#6a6f77', labelHalo: '#ffffff', shadow: 'rgba(40,30,15,0.28)',
};
const DARK: Pal = {
  name: 'd', bg: '#17191c', water: '#18252c', park: '#1b221d', building: '#23262a', buildingEdge: '#2b2e33', land: '#1a1c1f',
  casing: '#111214', rail: '#383b40', road: '#2f3238', path: '#25282d', place: '#c9c5bd', text: '#a19d96', halo: '#17191c',
  ink: '#eeebe5', onInk: '#17191c', conflict: '#f07a60', found: '#e870b6', panel: '#1d1f22', line: '#474b51', ink3: '#9d9991',
  kerb: '#e9b730', link: '#9d9991', labelHalo: '#141517', shadow: 'rgba(0,0,0,0.6)',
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
    trails: { 'line-color': p.ink },
    links: { 'line-color': ['case', ['get', 'conflict'], p.conflict, p.link] },
    'moves-casing': { 'line-color': p.labelHalo },
    moves: { 'line-color': p.ink },
    'moves-sent': { 'line-color': p.ink },
    'move-ends': { 'circle-color': p.panel, 'circle-stroke-color': p.ink },
    selected: { 'circle-color': p.panel, 'circle-stroke-color': p.ink },
    'curb-labels': { 'text-color': p.found, 'text-halo-color': p.labelHalo },
    'van-labels': { 'text-color': ['case', ['get', 'conflict'], p.conflict, p.ink], 'text-halo-color': p.labelHalo },
    'zone-names': { 'text-color': ['case', ['get', 'over'], p.conflict, p.ink], 'text-halo-color': p.labelHalo },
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
// rounded square = stopped. red fill only for a van with a predicted conflict.
function vanIcon(p: Pal, shape: 'circle' | 'square', conflict: boolean) {
  const S = 34;
  return canvas(S, S, (c) => {
    const m = S / 2;
    const body = (r: number) => { c.beginPath(); if (shape === 'circle') c.arc(m, m, r, 0, Math.PI * 2); else c.roundRect(m - r, m - r, r * 2, r * 2, r * 0.25); };
    c.shadowColor = p.shadow; c.shadowBlur = 5; c.shadowOffsetY = 1.5;
    body(12); c.fillStyle = p.panel; c.fill();
    c.shadowColor = 'transparent';
    if (conflict) { body(14.5); c.strokeStyle = p.conflict; c.lineWidth = 2; c.stroke(); }
    body(10); c.fillStyle = conflict ? p.conflict : p.ink; c.fill();
    strokeIcon(c, VAN, m - 6.5, m - 6.5, 13, p.onInk, 2.4);
  });
}

function headingIcon(p: Pal, conflict: boolean) {
  const S = 44;
  return canvas(S, S, (c) => {
    strokeIcon(c, CHEVRON, S / 2 - 6, -1.5, 12, p.labelHalo, 6);
    strokeIcon(c, CHEVRON, S / 2 - 6, -1.5, 12, conflict ? p.conflict : p.ink, 3);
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

// a zone on the map is its curb strip, the same picture as in the panel:
// yellow curb edge, one slot per bay (solid = parked now, outline = nothing seen),
// dashed slots for vans on their way that get a bay, then a red tick and red dashed slots for vans that may wait.
const bayKey = (st: Strip, p: Pal) => `strip-${p.name}-${st.cap}-${st.parked.length}-${st.over.length}-${st.fits.length}-${st.waits.length}`;

function baysIcon(p: Pal, cap: number, now: number, over: number, fits: number, waits: number) {
  const B = 12, G = 3, P = 5, K = 3;
  const empty = Math.max(0, cap - now);
  const slots = now + empty + over + fits;
  const w = P * 2 + K + G + (slots + waits) * (B + G) - G + (waits ? 2 + G : 0);
  const h = P * 2 + B;
  return canvas(w, h, (c) => {
    c.shadowColor = p.shadow; c.shadowBlur = 4; c.shadowOffsetY = 1;
    c.fillStyle = p.panel; c.beginPath(); c.roundRect(0.5, 0.5, w - 1, h - 1, 7); c.fill();
    c.shadowColor = 'transparent';
    c.strokeStyle = waits ? p.conflict : p.line; c.lineWidth = 1; c.stroke();
    c.fillStyle = p.kerb; c.beginPath(); c.roundRect(P, P, K, B, 1.5); c.fill();
    let x = P + K + G;
    const slot = (fill: string | null, stroke: string | null, dash: boolean) => {
      c.beginPath(); c.roundRect(x + 0.75, P + 0.75, B - 1.5, B - 1.5, 3);
      if (fill) { c.fillStyle = fill; c.fill(); }
      if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1.5; c.setLineDash(dash ? [2.5, 1.5] : []); c.stroke(); c.setLineDash([]); }
      x += B + G;
    };
    for (let i = 0; i < now; i++) slot(p.ink, null, false);
    for (let i = 0; i < empty; i++) slot(null, p.line, false);
    for (let i = 0; i < over; i++) slot(p.conflict, null, false);
    for (let i = 0; i < fits; i++) slot(null, p.ink3, true);
    if (waits) { c.fillStyle = p.conflict; c.beginPath(); c.roundRect(x, P - 1, 2, B + 2, 1); c.fill(); x += 2 + G; }
    for (let i = 0; i < waits; i++) slot(null, p.conflict, true);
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
type Glide = { from: [number, number]; to: [number, number]; t0: number };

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
        // bay pictures are made on demand, one per (capacity, parked now, expected peak)
        mm.on('styleimagemissing', (e) => {
          const b = /^strip-([ld])-(\d+)-(\d+)-(\d+)-(\d+)-(\d+)$/.exec(e.id);
          if (b && !mm.hasImage(e.id)) mm.addImage(e.id, baysIcon(b[1] === 'd' ? DARK : LIGHT, +b[2], +b[3], +b[4], +b[5], +b[6]), { pixelRatio: 2 });
        });

        for (const s of ['zones', 'zone-points', 'links', 'moves', 'trails', 'vans', 'curbs', 'selected', ...LABELLED.map((l) => `${l}-text`)]) mm.addSource(s, { type: 'geojson', data: fc([]) });

        mm.addLayer({ id: 'zone-fill', type: 'fill', source: 'zones', paint: { 'fill-color': ['case', ['get', 'over'], P.conflict, P.ink], 'fill-opacity': 0 } }); // the strip is the zone now; the fill stays only so the area can be tapped
        mm.addLayer({ id: 'zone-line', type: 'line', source: 'zones', paint: { 'line-color': ['case', ['get', 'over'], P.conflict, P.ink], 'line-width': 2, 'line-opacity': ['case', ['get', 'selected'], 0.9, 0] } });
        mm.addLayer({ id: 'trails', type: 'line', source: 'trails', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': P.ink, 'line-width': 2, 'line-opacity': 0.22 } });
        mm.addLayer({ id: 'links', type: 'line', source: 'links', layout: { 'line-cap': 'round' },
          paint: { 'line-color': ['case', ['get', 'conflict'], P.conflict, P.link], 'line-width': ['case', ['get', 'conflict'], 2, 1.25], 'line-dasharray': [2, 2] } });
        // the suggested move: where the van that won't fit should go instead, drawn like a painted lane line
        mm.addLayer({ id: 'moves-casing', type: 'line', source: 'moves', layout: { 'line-cap': 'butt' }, paint: { 'line-color': P.labelHalo, 'line-width': 6, 'line-opacity': ['case', ['any', ['get', 'focus'], ['get', 'sent']], 1, 0.5] } });
        mm.addLayer({ id: 'moves', type: 'line', source: 'moves', filter: ['!', ['get', 'sent']], layout: { 'line-cap': 'butt' }, paint: { 'line-color': P.ink, 'line-width': ['case', ['get', 'focus'], 3.5, 2.5], 'line-opacity': ['case', ['get', 'focus'], 1, 0.45], 'line-dasharray': [1.2, 0.8] } });
        mm.addLayer({ id: 'moves-sent', type: 'line', source: 'moves', filter: ['all', ['get', 'sent'], ['==', ['geometry-type'], 'LineString']], layout: { 'line-cap': 'round' }, paint: { 'line-color': P.ink, 'line-width': 3.5 } });
        mm.addLayer({ id: 'move-ends', type: 'circle', source: 'moves', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': ['case', ['get', 'focus'], 6, 4.5], 'circle-color': P.panel, 'circle-stroke-color': P.ink, 'circle-stroke-width': 2.5 } });
        mm.addLayer({ id: 'selected', type: 'circle', source: 'selected', paint: { 'circle-radius': 18, 'circle-color': P.panel, 'circle-opacity': 0.7, 'circle-stroke-color': P.ink, 'circle-stroke-width': 2 } });
        mm.addLayer({ id: 'curbs', type: 'symbol', source: 'curbs', layout: { 'icon-image': 'curb', 'icon-allow-overlap': true } });
        mm.addLayer({ id: 'van-heading', type: 'symbol', source: 'vans', filter: ['has', 'bearing'],
          layout: { 'icon-image': ['case', ['get', 'conflict'], 'van-heading-conflict', 'van-heading'], 'icon-rotate': ['get', 'bearing'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
        mm.addLayer({ id: 'vans', type: 'symbol', source: 'vans',
          layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['get', 'rank'] } });
        mm.addLayer({ id: 'zone-bays', type: 'symbol', source: 'zone-points',
          layout: { 'icon-image': ['get', 'bays'], 'icon-anchor': 'center', 'icon-allow-overlap': true } });
        mm.addLayer({ id: 'curb-labels', type: 'symbol', source: 'curbs-text',
          layout: { 'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': 12, 'text-anchor': 'left', 'text-offset': [1, 0] },
          paint: { 'text-color': P.found, 'text-halo-color': P.labelHalo, 'text-halo-width': 2 } });
        mm.addLayer({ id: 'van-labels', type: 'symbol', source: 'vans-text',
          layout: { 'symbol-sort-key': ['get', 'rank'], 'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': 12, 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 1.35 },
          paint: { 'text-color': ['case', ['get', 'conflict'], P.conflict, P.ink], 'text-halo-color': P.labelHalo, 'text-halo-width': 2 } });
        // zone names go last so they win any collision with a van label
        mm.addLayer({ id: 'zone-names', type: 'symbol', source: 'zone-points-text',
          layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 13, 'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 1.1, 'text-padding': 2 },
          paint: { 'text-color': ['case', ['get', 'over'], P.conflict, P.ink], 'text-halo-color': P.labelHalo, 'text-halo-width': 2 } });

        const click = (kind: 'van' | 'zone' | 'curb') => (e: MapLayerMouseEvent) => {
          const id = e.features?.[0]?.properties?.id;
          if (id) pick.current({ kind, id: String(id) });
        };
        // vans sit on top, so a tap on a van inside a zone picks the van
        mm.on('click', (e) => {
          const hit = mm.queryRenderedFeatures(e.point, { layers: ['vans', 'curbs', 'zone-bays', 'zone-fill'] })[0];
          if (!hit) return;
          const kind = hit.layer.id === 'vans' ? 'van' : hit.layer.id === 'curbs' ? 'curb' : 'zone';
          click(kind)({ ...e, features: [hit] } as unknown as MapLayerMouseEvent);
        });
        for (const l of ['vans', 'zone-fill', 'zone-bays', 'curbs']) {
          mm.on('mouseenter', l, () => { mm.getCanvas().style.cursor = 'pointer'; });
          mm.on('mouseleave', l, () => { mm.getCanvas().style.cursor = ''; });
        }

        ready.current = true;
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
    m.fitBounds(b, { padding: small ? { top: 80, bottom: 110, left: 70, right: 70 } : { top: 90, bottom: 60, left: 90, right: 90 }, maxZoom: 15.8, duration: 0 });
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
      glide.current.set(v.vehicleId, { from, to, t0: now });
      const tr = trails.current.get(v.vehicleId) ?? [];
      tr.push(to);
      if (tr.length > TRAIL) tr.shift();
      trails.current.set(v.vehicleId, tr);
    }
    for (const id of glide.current.keys()) if (!st.vans[id]) { glide.current.delete(id); trails.current.delete(id); }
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
        id: v.vehicleId, label: v.vehicleId.replace('VAN-', ''), conflict, ...(b == null ? {} : { bearing: b }),
        icon: `van-${stopped ? 'stopped' : 'moving'}${conflict ? '-conflict' : ''}`,
        rank: conflict ? 0 : stopped ? 2 : 1,
      }));
      const z = v.heading ? st.zones[v.heading] : null;
      if (z && v.zoneId !== z.zoneId) {
        links.push({ type: 'Feature', properties: { conflict: st.clashes[v.vehicleId]?.zoneId === z.zoneId }, geometry: { type: 'LineString', coordinates: [p, [z.lon, z.lat]] } });
      }
    }
    put(m, 'vans', fc(vans));
    const moves: GeoJSON.Feature[] = [];
    for (const c of Object.values(st.clashes)) {
      const p = pos.get(c.vehicleId);
      const to = c.to ? st.zones[c.to.stopId] : null;
      if (!p || !to || c.action === 'hold') continue;
      const props = { focus: focusRef.current === c.vehicleId, sent: sentRef.current.has(c.vehicleId) };
      moves.push({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: [p, [to.lon, to.lat]] } });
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
      <TileNote tiles={tiles} />
    </div>
  );
}

function TileNote({ tiles }: { tiles: Tiles }) {
  if (tiles === 'ok') return null;
  const text = tiles === 'loading' ? 'Loading street map…'
    : tiles === 'slow' ? 'Street map is slow to load. Zones, vans and curbs are already at their GPS positions.'
    : 'Street map didn’t load (tile server blocked or offline). Zones, vans and curbs are at their real GPS positions, roads aren’t shown.';
  return (
    <p role="status" className={`lift pointer-events-none absolute bottom-3 left-3 z-10 max-w-[360px] rounded-xl border border-line px-3.5 py-2.5 text-xs max-sm:right-14 ${tiles === 'failed' ? 'bg-panel text-ink' : 'bg-panel/95 text-ink-2'}`}>
      {text}
    </p>
  );
}

function at(g: Glide, now: number): [number, number] {
  const k = Math.min(1, (now - g.t0) / GLIDE_MS);
  return [g.from[0] + (g.to[0] - g.from[0]) * k, g.from[1] + (g.to[1] - g.from[1]) * k];
}

function drawStatic(m: MLMap, st: State, s: Selection, p: Pal) {
  const zones = Object.values(st.zones);
  const red = new Set(Object.values(st.clashes).map((c) => c.zoneId));
  (m.getSource('zones') as GeoJSONSource | undefined)?.setData(fc(zones.map((z) => ({
    type: 'Feature',
    properties: { id: z.zoneId, over: red.has(z.zoneId), selected: s?.kind === 'zone' && s.id === z.zoneId },
    geometry: { type: 'Polygon', coordinates: [circle(z.lon, z.lat, Math.max(z.radiusM, 40))] },
  }))));
  put(m, 'zone-points', fc(zones.map((z) =>
    pt(z.lon, z.lat, { id: z.zoneId, name: z.name, over: red.has(z.zoneId), bays: bayKey(stripFor(st, z.zoneId), p) }))));
  put(m, 'curbs', fc(curbs(st).map((c) =>
    pt(c.spot.lon, c.spot.lat, { id: c.spot.spotId, label: `Curb ${c.n}` }))));
}
