'use client';
// the street: zones as circles coloured by how full they'll be, vans as small tags,
// a dashed line from a van to the zone it's about to find full, and curbs we discovered.
import maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import type { State } from '@/lib/store';
import type { Pressure } from '@/lib/types';

const CENTER: [number, number] = [77.6035, 12.9785];

// streets come from openfreemap (free, no key). we pull their light "positron" style and
// repaint it for night: dark ground, faint roads, quiet labels, so our own stuff stands out.
const BASE_STYLE = 'https://tiles.openfreemap.org/styles/positron';
const FALLBACK: maplibregl.StyleSpecification = { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#120f0c' } }] };

async function nightStyle(): Promise<maplibregl.StyleSpecification> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const style = (await fetch(BASE_STYLE, { signal: ctrl.signal }).then((r) => r.json())) as maplibregl.StyleSpecification;
    clearTimeout(t);
    for (const l of style.layers) {
      const id = l.id;
      const p = ((l as { paint?: Record<string, unknown> }).paint ??= {});
      if (l.type === 'background') p['background-color'] = '#120f0c';
      else if (l.type === 'fill') {
        p['fill-color'] = /water/.test(id) ? '#0f1719' : /park|wood|grass|landcover/.test(id) ? '#14150f' : /building/.test(id) ? '#1d1813' : '#15110e';
        p['fill-outline-color'] = /building/.test(id) ? '#261f18' : 'rgba(0,0,0,0)';
        if (/building/.test(id)) p['fill-opacity'] = 1;
      } else if (l.type === 'line') {
        if (/boundary|admin/.test(id)) (l.layout ??= {}).visibility = 'none';
        else if (/water/.test(id)) p['line-color'] = '#13202a';
        else if (/rail/.test(id)) p['line-color'] = '#2a231c';
        else if (/casing/.test(id)) p['line-color'] = '#120f0c';
        else p['line-color'] = /motorway|trunk|primary/.test(id) ? '#463a2c' : /secondary|tertiary/.test(id) ? '#362d23' : '#28211b';
      } else if (l.type === 'symbol') {
        if (/poi/.test(id)) { (l.layout ??= {}).visibility = 'none'; continue; }
        p['text-color'] = /place/.test(id) ? '#8a7b66' : '#6e624f';
        p['text-halo-color'] = '#120f0c';
        p['text-halo-width'] = 1.2;
      }
    }
    return style;
  } catch {
    return FALLBACK; // no streets, everything else still works
  }
}

const PRESSURE_COLOR: Record<Pressure, string> = { low: '#74c47a', medium: '#74c47a', full: '#f09a3a', high: '#e8573d' };
const TRAIL = 10; // gps points of tail behind each van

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

export function StreetMap({ state, focus, onPick }: { state: State; focus: string | null; onPick: (vehicleId: string) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const labels = useRef(new Map<string, maplibregl.Marker>());
  const trails = useRef(new Map<string, [number, number][]>());
  const loaded = useRef(false);
  const framed = useRef(false);
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    if (!el.current) return;
    let dead = false;
    let m: MLMap | null = null;
    nightStyle().then((style) => {
      if (dead || !el.current) return;
      m = new maplibregl.Map({ container: el.current, style, center: CENTER, zoom: 14.6, attributionControl: { compact: true }, dragRotate: false });
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
      const mm = m;
      // style.load, not load: load waits for basemap tiles, and our layers shouldn't depend on them
      mm.once('style.load', () => {
        mm.addSource('zones', { type: 'geojson', data: fc([]) });
        mm.addSource('links', { type: 'geojson', data: fc([]) });
        mm.addSource('spots', { type: 'geojson', data: fc([]) });
        mm.addSource('trails', { type: 'geojson', data: fc([]), lineMetrics: true });
        mm.addLayer({ id: 'zone-fill', type: 'fill', source: 'zones', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.13 } });
        mm.addLayer({ id: 'zone-line', type: 'line', source: 'zones', paint: { 'line-color': ['get', 'color'], 'line-width': 2, 'line-dasharray': [3, 2] } });
        mm.addLayer({ id: 'trails', type: 'line', source: 'trails', layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-width': 3, 'line-gradient': ['interpolate', ['linear'], ['line-progress'], 0, 'rgba(243,182,50,0)', 1, 'rgba(243,182,50,0.55)'] } });
        mm.addLayer({ id: 'links', type: 'line', source: 'links', paint: { 'line-color': '#e8573d', 'line-width': 1.6, 'line-dasharray': [2, 2] } });
        mm.addLayer({ id: 'spot-halo', type: 'circle', source: 'spots', paint: { 'circle-radius': 15, 'circle-color': '#83b6df', 'circle-opacity': 0.1, 'circle-stroke-color': '#83b6df', 'circle-stroke-width': 1.5, 'circle-stroke-opacity': 0.8 } });
        mm.addLayer({ id: 'spot-dot', type: 'circle', source: 'spots', paint: { 'circle-radius': 3.5, 'circle-color': '#83b6df' } });
        // markers glide between gps points, but not while the map itself is moving
        mm.on('movestart', () => el.current?.classList.add('map-moving'));
        mm.on('moveend', () => el.current?.classList.remove('map-moving'));
        loaded.current = true;
        draw(mm, latest.current, trails.current);
        sync(latest.current);
      });
      map.current = mm;
    });
    return () => { dead = true; m?.remove(); map.current = null; loaded.current = false; markers.current.clear(); labels.current.clear(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // markers and labels live outside maplibre's layers, so they're kept in step here
  function sync(st: State) {
    const m = map.current;
    if (!m) return;

    const zs = Object.values(st.zones);
    if (!framed.current && zs.length) {
      framed.current = true;
      const b = new maplibregl.LngLatBounds();
      zs.forEach((z) => b.extend([z.lon, z.lat]));
      m.fitBounds(b, { padding: { top: 110, bottom: 210, left: 80, right: 80 }, maxZoom: 15.6, duration: 0 });
    }

    for (const z of zs) {
      let lb = labels.current.get(z.zoneId);
      if (!lb) {
        const node = document.createElement('div');
        node.className = 'zone-label';
        lb = new maplibregl.Marker({ element: node, anchor: 'top', offset: [0, 28] }).setLngLat([z.lon, z.lat]).addTo(m);
        labels.current.set(z.zoneId, lb);
      }
      const node = lb.getElement();
      node.dataset.pressure = z.pressure;
      node.innerHTML = `<span>${z.name}</span><b>${z.vansNow}/${z.capacity}</b>`;
    }

    const seen = new Set<string>();
    for (const v of Object.values(st.vans)) {
      if (typeof v.lat !== 'number') continue;
      seen.add(v.vehicleId);

      const tr = trails.current.get(v.vehicleId) ?? [];
      const last = tr[tr.length - 1];
      if (!last || last[0] !== v.lon || last[1] !== v.lat) tr.push([v.lon, v.lat]);
      if (tr.length > TRAIL) tr.shift();
      trails.current.set(v.vehicleId, tr);

      let mk = markers.current.get(v.vehicleId);
      if (!mk) {
        const node = document.createElement('button');
        node.type = 'button';
        node.className = 'van-marker';
        node.addEventListener('click', () => onPick(v.vehicleId));
        mk = new maplibregl.Marker({ element: node, anchor: 'left', offset: [-7, 0] }).setLngLat([v.lon, v.lat]).addTo(m);
        markers.current.set(v.vehicleId, mk);
      }
      mk.setLngLat([v.lon, v.lat]);
      const node = mk.getElement();
      const clash = !!st.clashes[v.vehicleId];
      const parked = v.speed < 3;
      const status = clash ? 'clash' : parked ? 'parked' : 'moving';
      node.dataset.status = status;
      node.dataset.focus = String(focusRef.current === v.vehicleId);
      node.setAttribute('aria-label', `${v.vehicleId}, ${clash ? 'heading for a full curb' : parked ? 'parked' : 'driving'}`);
      node.innerHTML = `<span class="van-dot"></span><span class="van-tag"><b>${v.vehicleId.replace('VAN-', '')}</b>${parked ? '<i>P</i>' : `<i>${Math.round(v.speed)}</i>`}</span>`;
    }
    for (const [id, mk] of markers.current) if (!seen.has(id)) { mk.remove(); markers.current.delete(id); trails.current.delete(id); }
  }

  const focusRef = useRef(focus);
  focusRef.current = focus;

  useEffect(() => {
    const m = map.current;
    if (!m || !loaded.current) return;
    sync(state);
    draw(m, state, trails.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, focus]);

  // picking a van (on the map or a card) brings it to the middle
  useEffect(() => {
    const v = focus ? latest.current.vans[focus] : null;
    const m = map.current;
    if (!v || !m) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    m.easeTo({ center: [v.lon, v.lat], zoom: Math.max(m.getZoom(), 15.6), duration: still ? 0 : 700 });
  }, [focus]);

  return (
    <div className="relative h-full w-full bg-night">
      <div className="absolute inset-0">
        {/* maplibre sets position: relative on this one, so it gets its own wrapper */}
        <div ref={el} className="h-full w-full" />
      </div>
      {/* soft vignette so the edges of the map fall away into the room */}
      <div aria-hidden className="pointer-events-none absolute inset-0 shadow-[inset_0_0_120px_40px_rgb(18_15_12/0.92)]" />
      <style>{`
        .van-marker { display: flex; align-items: center; gap: 5px; background: none; border: 0; padding: 0; cursor: pointer; transition: transform 1.9s linear; }
        .map-moving .van-marker { transition: none; }
        @media (prefers-reduced-motion: reduce) { .van-marker { transition: none; } }
        .van-dot { position: relative; width: 14px; height: 14px; border-radius: 99px; background: var(--kerb); box-shadow: 0 0 0 3px rgb(243 182 50 / 0.2), 0 0 16px rgb(243 182 50 / 0.6); }
        .van-marker[data-status="parked"] .van-dot { background: var(--night); box-shadow: inset 0 0 0 3px var(--cream-2); }
        .van-marker[data-status="clash"] .van-dot { background: var(--clash); box-shadow: 0 0 0 3px rgb(232 87 61 / 0.22), 0 0 16px rgb(232 87 61 / 0.7); }
        .van-marker[data-status="clash"] .van-dot::after { content: ''; position: absolute; inset: 0; border-radius: inherit; border: 2px solid var(--clash); animation: ping 1.4s ease-out infinite; }
        .van-tag { display: flex; align-items: baseline; gap: 4px; padding: 2px 5px; border-radius: 4px; background: rgb(18 15 12 / 0.85); box-shadow: 0 0 0 1px var(--rule-strong);
          font: 600 11px/1.2 var(--font-overpass-mono), monospace; font-variant-numeric: tabular-nums; color: var(--cream); }
        .van-tag i { font-style: normal; font-weight: 400; color: var(--cream-3); font-size: 10px; }
        .van-marker[data-status="clash"] .van-tag { box-shadow: 0 0 0 1px var(--clash); }
        .van-marker[data-focus="true"] .van-tag { background: var(--kerb); color: var(--kerb-ink); box-shadow: none; }
        .van-marker[data-focus="true"] .van-tag i { color: rgb(18 18 18 / 0.6); }
        @media (prefers-reduced-motion: reduce) { .van-marker .van-dot::after { animation: none; } }
        .zone-label { display: flex; gap: 6px; align-items: baseline; pointer-events: none; padding: 3px 8px; border-radius: 5px;
          background: rgb(26 22 18 / 0.92); box-shadow: 0 0 0 1px var(--rule-strong); font: 600 11.5px/1.35 var(--font-overpass), sans-serif; color: var(--cream); white-space: nowrap; }
        .zone-label b { font-family: var(--font-overpass-mono), monospace; font-weight: 500; color: var(--cream-3); }
        .zone-label[data-pressure="full"] b { color: var(--busy); }
        .zone-label[data-pressure="high"] { box-shadow: 0 0 0 1px var(--clash); }
        .zone-label[data-pressure="high"] b { color: var(--clash); }
        @media (max-width: 640px) { .zone-label { display: none; } }
      `}</style>
    </div>
  );
}

function draw(m: MLMap, st: State, trails: Map<string, [number, number][]>) {
  const zones = Object.values(st.zones);
  (m.getSource('zones') as GeoJSONSource | undefined)?.setData(fc(zones.map((z) => ({
    type: 'Feature',
    properties: { color: PRESSURE_COLOR[z.pressure] },
    geometry: { type: 'Polygon', coordinates: [circle(z.lon, z.lat, Math.max(z.radiusM, 45))] },
  }))));

  const links: GeoJSON.Feature[] = [];
  for (const c of Object.values(st.clashes)) {
    const v = st.vans[c.vehicleId], z = st.zones[c.zoneId];
    if (v && z) links.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[v.lon, v.lat], [z.lon, z.lat]] } });
  }
  (m.getSource('links') as GeoJSONSource | undefined)?.setData(fc(links));

  const tails: GeoJSON.Feature[] = [];
  for (const tr of trails.values()) if (tr.length > 1) tails.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: tr } });
  (m.getSource('trails') as GeoJSONSource | undefined)?.setData(fc(tails));

  (m.getSource('spots') as GeoJSONSource | undefined)?.setData(fc(Object.values(st.spots).map((s) => ({
    type: 'Feature', properties: { vans: s.vans }, geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
  }))));
}
