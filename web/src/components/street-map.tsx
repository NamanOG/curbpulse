'use client';
// the street. everything is drawn as maplibre layers (not html markers) so labels can't pile on
// top of each other: maplibre drops a label that would collide and keeps the icon.
//   zones: a ring on the street, their bays above it, their name below
//   vans: circle = moving, square = stopped, red ring = predicted conflict
//   lines: grey dashed = where a van is heading, red dashed = heading into a conflict
//   discovered curbs: magenta diamond
import maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap, MapLayerMouseEvent } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import type { State } from '@/lib/store';
import { curbs, isStopped, type Selection } from '@/lib/derive';

const CENTER: [number, number] = [77.6035, 12.9785];
const BASE_STYLE = 'https://tiles.openfreemap.org/styles/positron';
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
const FALLBACK: maplibregl.StyleSpecification = { version: 8, sources: {}, glyphs: GLYPHS, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#e4e0d8' } }] };

const INK = '#17191c', CONFLICT = '#c4361a', FOUND = '#a8186f', LINE = '#b9b3a8';

// positron is already quiet. this makes roads read as roads (white on concrete, grey edges),
// labels dark enough to read, and drops the shop and bus stop icons we don't need.
async function streetStyle(): Promise<maplibregl.StyleSpecification> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const style = (await fetch(BASE_STYLE, { signal: ctrl.signal }).then((r) => r.json())) as maplibregl.StyleSpecification;
    clearTimeout(t);
    for (const l of style.layers) {
      const id = l.id;
      const p = ((l as { paint?: Record<string, unknown> }).paint ??= {});
      if (l.type === 'background') p['background-color'] = '#e4e0d8';
      else if (l.type === 'fill') {
        if (/water/.test(id)) p['fill-color'] = '#c3d2d9';
        else if (/park|wood|grass/.test(id)) p['fill-color'] = '#d9dfcd';
        else if (/building/.test(id)) { p['fill-color'] = '#d8d3ca'; p['fill-outline-color'] = '#cbc5ba'; }
        else if (/residential|landuse/.test(id)) p['fill-color'] = '#e1ddd4';
      } else if (l.type === 'line') {
        if (/boundary|admin/.test(id)) (l.layout ??= {}).visibility = 'none';
        else if (/casing/.test(id)) p['line-color'] = '#bdb6aa';
        else if (/rail/.test(id)) p['line-color'] = '#aaa397';
        else if (/water/.test(id)) p['line-color'] = '#c3d2d9';
        else if (/highway|road|street|minor|major|motorway|path/.test(id)) p['line-color'] = /path/.test(id) ? '#f4f2ee' : '#ffffff';
      } else if (l.type === 'symbol') {
        if (/poi|transit|aeroway/.test(id)) { (l.layout ??= {}).visibility = 'none'; continue; }
        p['text-color'] = /place/.test(id) ? '#3c4046' : '#4b4f55';
        p['text-halo-color'] = '#f4f2ee';
        p['text-halo-width'] = 1.5;
      }
    }
    return style;
  } catch {
    return FALLBACK; // no streets, our own layers still work
  }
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

function vanIcon(shape: 'circle' | 'square', conflict: boolean) {
  const S = 26;
  return canvas(S, S, (c) => {
    const m = S / 2;
    if (conflict) { c.beginPath(); c.arc(m, m, 11.5, 0, Math.PI * 2); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill(); c.strokeStyle = CONFLICT; c.lineWidth = 2; c.stroke(); }
    c.fillStyle = '#fff';
    if (shape === 'circle') { c.beginPath(); c.arc(m, m, 7.5, 0, Math.PI * 2); c.fill(); c.beginPath(); c.arc(m, m, 5.5, 0, Math.PI * 2); }
    else { c.fillRect(m - 7, m - 7, 14, 14); c.beginPath(); c.rect(m - 5, m - 5, 10, 10); }
    c.fillStyle = conflict ? CONFLICT : INK;
    c.fill();
  });
}

function curbIcon() {
  return canvas(22, 22, (c) => {
    const d = (r: number) => { c.beginPath(); c.moveTo(11, 11 - r); c.lineTo(11 + r, 11); c.lineTo(11, 11 + r); c.lineTo(11 - r, 11); c.closePath(); };
    d(9); c.fillStyle = '#fff'; c.fill();
    d(7); c.fillStyle = FOUND; c.fill();
  });
}

// a zone's bays: solid = parked now, dashed outline = expected in the next 10 min,
// plain outline = nothing seen or expected, red past the line = more vans than bays
const bayKey = (capacity: number, now: number, peak: number) => `bays-${capacity}-${now}-${Math.max(now, peak)}`;

function baysIcon(capacity: number, now: number, peak: number) {
  const total = Math.max(capacity, now, peak);
  const B = 10, G = 3, P = 4;
  const over = total > capacity;
  const w = P * 2 + total * B + (total - 1) * G + (over ? 4 : 0);
  const h = P * 2 + B;
  return canvas(w, h, (c) => {
    c.fillStyle = '#fff'; c.strokeStyle = over ? CONFLICT : INK; c.lineWidth = 1;
    c.beginPath(); c.roundRect(0.5, 0.5, w - 1, h - 1, 3); c.fill(); c.stroke();
    let x = P;
    for (let i = 0; i < total; i++) {
      if (i === capacity && over) { c.strokeStyle = CONFLICT; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x - 0.5, 2); c.lineTo(x - 0.5, h - 2); c.stroke(); x += 4; }
      const col = i >= capacity ? CONFLICT : INK;
      if (i < now) { c.fillStyle = col; c.fillRect(x, P, B, B); }
      else {
        const expected = i < peak;
        c.strokeStyle = expected ? col : LINE; c.lineWidth = 1.5;
        c.setLineDash(expected ? [2.5, 1.5] : []);
        c.strokeRect(x + 0.75, P + 0.75, B - 1.5, B - 1.5);
        c.setLineDash([]);
      }
      x += B + G;
    }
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

const GLIDE_MS = 1800; // gps points come every ~2 s, so a van glides to the next one instead of jumping
const TRAIL = 8;
const FONT = ['Noto Sans Bold'];
type Glide = { from: [number, number]; to: [number, number]; t0: number };

export function StreetMap({ state, selected, onSelect }: { state: State; selected: Selection; onSelect: (s: Selection) => void }) {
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

  useEffect(() => {
    if (!el.current) return;
    let dead = false;
    let m: MLMap | null = null;
    streetStyle().then((style) => {
      if (dead || !el.current) return;
      m = new maplibregl.Map({ container: el.current, style, center: CENTER, zoom: 14.6, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
      m.touchZoomRotate.disableRotation();
      const mm = m;
      // style.load, not load: load waits for basemap tiles, and our layers shouldn't depend on them
      mm.once('style.load', () => {
        mm.addImage('van-moving', vanIcon('circle', false), { pixelRatio: 2 });
        mm.addImage('van-stopped', vanIcon('square', false), { pixelRatio: 2 });
        mm.addImage('van-moving-conflict', vanIcon('circle', true), { pixelRatio: 2 });
        mm.addImage('van-stopped-conflict', vanIcon('square', true), { pixelRatio: 2 });
        mm.addImage('curb', curbIcon(), { pixelRatio: 2 });
        // bay pictures are made on demand, one per (capacity, parked now, expected peak)
        mm.on('styleimagemissing', (e) => {
          const b = /^bays-(\d+)-(\d+)-(\d+)$/.exec(e.id);
          if (b && !mm.hasImage(e.id)) mm.addImage(e.id, baysIcon(+b[1], +b[2], +b[3]), { pixelRatio: 2 });
        });

        for (const s of ['zones', 'zone-points', 'links', 'trails', 'vans', 'curbs', 'selected', ...LABELLED.map((l) => `${l}-text`)]) mm.addSource(s, { type: 'geojson', data: fc([]) });

        mm.addLayer({ id: 'zone-fill', type: 'fill', source: 'zones', paint: { 'fill-color': ['case', ['get', 'over'], CONFLICT, INK], 'fill-opacity': ['case', ['get', 'over'], 0.12, 0.06] } });
        mm.addLayer({ id: 'zone-line', type: 'line', source: 'zones', paint: { 'line-color': ['case', ['get', 'over'], CONFLICT, INK], 'line-width': ['case', ['get', 'selected'], 3, 1.5] } });
        mm.addLayer({ id: 'trails', type: 'line', source: 'trails', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': INK, 'line-width': 2, 'line-opacity': 0.22 } });
        mm.addLayer({ id: 'links', type: 'line', source: 'links', layout: { 'line-cap': 'round' },
          paint: { 'line-color': ['case', ['get', 'conflict'], CONFLICT, '#6a6f77'], 'line-width': ['case', ['get', 'conflict'], 2, 1.25], 'line-dasharray': [2, 2] } });
        mm.addLayer({ id: 'selected', type: 'circle', source: 'selected', paint: { 'circle-radius': 18, 'circle-color': '#ffffff', 'circle-opacity': 0.7, 'circle-stroke-color': INK, 'circle-stroke-width': 2 } });
        mm.addLayer({ id: 'curbs', type: 'symbol', source: 'curbs', layout: { 'icon-image': 'curb', 'icon-allow-overlap': true } });
        mm.addLayer({ id: 'vans', type: 'symbol', source: 'vans',
          layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['get', 'rank'] } });
        mm.addLayer({ id: 'zone-bays', type: 'symbol', source: 'zone-points',
          layout: { 'icon-image': ['get', 'bays'], 'icon-anchor': 'bottom', 'icon-offset': [0, -16], 'icon-allow-overlap': true } });
        mm.addLayer({ id: 'curb-labels', type: 'symbol', source: 'curbs-text',
          layout: { 'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': 12, 'text-anchor': 'left', 'text-offset': [1, 0] },
          paint: { 'text-color': FOUND, 'text-halo-color': '#fff', 'text-halo-width': 2 } });
        mm.addLayer({ id: 'van-labels', type: 'symbol', source: 'vans-text',
          layout: { 'symbol-sort-key': ['get', 'rank'], 'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': 12, 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 0.95 },
          paint: { 'text-color': ['case', ['get', 'conflict'], CONFLICT, INK], 'text-halo-color': '#fff', 'text-halo-width': 2 } });
        // zone names go last so they win any collision with a van label
        mm.addLayer({ id: 'zone-names', type: 'symbol', source: 'zone-points-text',
          layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 13, 'text-anchor': 'top', 'text-offset': [0, 1.4], 'text-padding': 2 },
          paint: { 'text-color': ['case', ['get', 'over'], CONFLICT, INK], 'text-halo-color': '#fff', 'text-halo-width': 2 } });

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
        drawStatic(mm, latest.current, sel.current);
        retarget(latest.current);
        frameAll(mm);
      });
      map.current = mm;
    });
    return () => { dead = true; if (raf.current) cancelAnimationFrame(raf.current); m?.remove(); map.current = null; ready.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function frameAll(m: MLMap) {
    const st = latest.current;
    if (framed.current || !Object.keys(st.zones).length) return;
    framed.current = true;
    const b = new maplibregl.LngLatBounds();
    Object.values(st.zones).forEach((z) => b.extend([z.lon, z.lat]));
    Object.values(st.spots).forEach((s) => b.extend([s.lon, s.lat]));
    const small = (el.current?.clientWidth ?? 1000) < 640;
    m.fitBounds(b, { padding: small ? { top: 50, bottom: 30, left: 30, right: 30 } : { top: 90, bottom: 60, left: 90, right: 90 }, maxZoom: 15.8, duration: 0 });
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
      vans.push(pt(p[0], p[1], {
        id: v.vehicleId, label: v.vehicleId.replace('VAN-', ''), conflict,
        icon: `van-${stopped ? 'stopped' : 'moving'}${conflict ? '-conflict' : ''}`,
        rank: conflict ? 0 : stopped ? 2 : 1,
      }));
      const z = v.heading ? st.zones[v.heading] : null;
      if (z && v.zoneId !== z.zoneId) {
        links.push({ type: 'Feature', properties: { conflict: st.clashes[v.vehicleId]?.zoneId === z.zoneId }, geometry: { type: 'LineString', coordinates: [p, [z.lon, z.lat]] } });
      }
    }
    put(m, 'vans', fc(vans));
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
    drawStatic(m, state, selected);
    retarget(state);
    drawVans(m, state, selected, performance.now());
    frameAll(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, selected]);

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
    </div>
  );
}

function at(g: Glide, now: number): [number, number] {
  const k = Math.min(1, (now - g.t0) / GLIDE_MS);
  return [g.from[0] + (g.to[0] - g.from[0]) * k, g.from[1] + (g.to[1] - g.from[1]) * k];
}

function drawStatic(m: MLMap, st: State, s: Selection) {
  const zones = Object.values(st.zones);
  (m.getSource('zones') as GeoJSONSource | undefined)?.setData(fc(zones.map((z) => ({
    type: 'Feature',
    properties: { id: z.zoneId, over: z.pressure === 'high', selected: s?.kind === 'zone' && s.id === z.zoneId },
    geometry: { type: 'Polygon', coordinates: [circle(z.lon, z.lat, Math.max(z.radiusM, 40))] },
  }))));
  put(m, 'zone-points', fc(zones.map((z) =>
    pt(z.lon, z.lat, { id: z.zoneId, name: z.name, over: z.pressure === 'high', bays: bayKey(z.capacity, z.vansNow, z.peak10m) }))));
  put(m, 'curbs', fc(curbs(st).map((c) =>
    pt(c.spot.lon, c.spot.lat, { id: c.spot.spotId, label: `Curb ${c.n}` }))));
}
