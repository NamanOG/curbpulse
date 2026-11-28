'use client';
// the street: zones as circles coloured by how full they'll be, vans as small tags,
// a dashed line from a van to the zone it's about to find full, and curbs we discovered.
import maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import type { State } from '@/lib/store';
import type { Pressure } from '@/lib/types';

const CENTER: [number, number] = [77.6035, 12.9785];

// carto's light basemap (positron), no key needed. if it doesn't load the map is just dark, everything else still works.
const STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    base: {
      type: 'raster',
      tiles: ['a', 'b', 'c', 'd'].map((s) => `https://${s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png`),
      tileSize: 256,
      attribution: '© OpenStreetMap contributors © CARTO',
    },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#ecebe6' } },
    { id: 'base', type: 'raster', source: 'base', paint: { 'raster-saturation': -1 } },
  ],
};

const PRESSURE_COLOR: Record<Pressure, string> = { low: '#1f8a4c', medium: '#1f8a4c', full: '#b9770e', high: '#d0433b' };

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
  const loaded = useRef(false);
  const framed = useRef(false);
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({ container: el.current, style: STYLE, center: CENTER, zoom: 14.6, attributionControl: { compact: true }, dragRotate: false });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    // style.load, not load: load waits for basemap tiles, and our layers shouldn't depend on them
    m.once('style.load', () => {
      m.addSource('zones', { type: 'geojson', data: fc([]) });
      m.addSource('links', { type: 'geojson', data: fc([]) });
      m.addSource('spots', { type: 'geojson', data: fc([]) });
      m.addLayer({ id: 'zone-fill', type: 'fill', source: 'zones', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.16 } });
      m.addLayer({ id: 'zone-line', type: 'line', source: 'zones', paint: { 'line-color': ['get', 'color'], 'line-width': 2 } });
      m.addLayer({ id: 'links', type: 'line', source: 'links', paint: { 'line-color': '#d0433b', 'line-width': 1.5, 'line-dasharray': [2, 2] } });
      m.addLayer({ id: 'spot-halo', type: 'circle', source: 'spots', paint: { 'circle-radius': 14, 'circle-color': '#2f6fb3', 'circle-opacity': 0.1, 'circle-stroke-color': '#2f6fb3', 'circle-stroke-width': 1.5, 'circle-stroke-opacity': 0.8 } });
      m.addLayer({ id: 'spot-dot', type: 'circle', source: 'spots', paint: { 'circle-radius': 3.5, 'circle-color': '#2f6fb3' } });
      // markers glide between gps points, but not while the map itself is moving
      m.on('movestart', () => el.current?.classList.add('map-moving'));
      m.on('moveend', () => el.current?.classList.remove('map-moving'));
      loaded.current = true;
      draw(m, latest.current);
    });
    map.current = m;
    return () => { m.remove(); map.current = null; loaded.current = false; markers.current.clear(); labels.current.clear(); };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (loaded.current) draw(m, state);

    // frame all the zones once they first show up
    const zs = Object.values(state.zones);
    if (!framed.current && zs.length) {
      framed.current = true;
      const b = new maplibregl.LngLatBounds();
      zs.forEach((z) => b.extend([z.lon, z.lat]));
      m.fitBounds(b, { padding: { top: 70, bottom: 120, left: 70, right: 70 }, maxZoom: 15.6, duration: 0 });
    }

    // zone names sit under each circle
    for (const z of Object.values(state.zones)) {
      let lb = labels.current.get(z.zoneId);
      if (!lb) {
        const node = document.createElement('div');
        node.className = 'zone-label';
        lb = new maplibregl.Marker({ element: node, anchor: 'top', offset: [0, 26] }).setLngLat([z.lon, z.lat]).addTo(m);
        labels.current.set(z.zoneId, lb);
      }
      lb.getElement().innerHTML = `<span>${z.name}</span><b>${z.vansNow}/${z.capacity}</b>`;
    }

    // vans are html markers so they can carry a readable tag and glide between points
    const seen = new Set<string>();
    for (const v of Object.values(state.vans)) {
      if (typeof v.lat !== 'number') continue;
      seen.add(v.vehicleId);
      let mk = markers.current.get(v.vehicleId);
      if (!mk) {
        const node = document.createElement('button');
        node.type = 'button';
        node.className = 'van-marker';
        node.addEventListener('click', () => onPick(v.vehicleId));
        mk = new maplibregl.Marker({ element: node }).setLngLat([v.lon, v.lat]).addTo(m);
        markers.current.set(v.vehicleId, mk);
      }
      mk.setLngLat([v.lon, v.lat]);
      const node = mk.getElement();
      const clash = !!state.clashes[v.vehicleId];
      const parked = v.speed < 3;
      const status = clash ? 'clash' : parked ? 'parked' : 'moving';
      node.dataset.status = status;
      node.setAttribute('aria-label', `${v.vehicleId}, ${clash ? 'heading for a full curb' : parked ? 'parked' : 'driving'}`);
      node.innerHTML = `<span class="van-tag" data-status="${status}" data-focus="${focus === v.vehicleId}">${v.vehicleId.replace('VAN-', '')}</span>`;
    }
    for (const [id, mk] of markers.current) if (!seen.has(id)) { mk.remove(); markers.current.delete(id); }
  }, [state, focus, onPick]);

  // picking a van (on the map or a card) brings it to the middle
  useEffect(() => {
    const v = focus ? latest.current.vans[focus] : null;
    const m = map.current;
    if (!v || !m) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    m.easeTo({ center: [v.lon, v.lat], zoom: Math.max(m.getZoom(), 15.6), duration: still ? 0 : 700 });
  }, [focus]);

  return (
    <div className="relative h-full w-full">
      <div className="absolute inset-0">
        {/* maplibre sets position: relative on this one, so it gets its own wrapper */}
        <div ref={el} className="h-full w-full" />
      </div>
      <style>{`
        .van-marker { background: none; border: 0; padding: 0; cursor: pointer; }
        .van-tag { display: grid; place-items: center; min-width: 26px; height: 20px; padding: 0 5px; border-radius: 5px;
          font: 600 11px/1 var(--font-overpass-mono), monospace; font-variant-numeric: tabular-nums;
          background: #16171a; color: #fbfaf7; box-shadow: 0 1px 2px rgb(0 0 0 / 0.25); }
        .van-tag[data-status="parked"] { background: #fbfaf7; color: #16171a; box-shadow: 0 0 0 1px #cfccc3; }
        .van-tag[data-status="clash"] { background: #d0433b; color: #fff; }
        .van-tag[data-focus="true"] { outline: 2px solid #16171a; outline-offset: 2px; }
        .map-moving .van-marker { transition: none; }
        .zone-label { display: flex; gap: 6px; align-items: baseline; pointer-events: none; padding: 2px 7px; border-radius: 5px;
          background: rgb(251 250 247 / 0.92); box-shadow: 0 0 0 1px #e0ded7; font: 600 11.5px/1.35 var(--font-overpass), sans-serif; color: #16171a; white-space: nowrap; }
        @media (max-width: 640px) { .zone-label { display: none; } }
        .zone-label b { font-family: var(--font-overpass-mono), monospace; font-weight: 500; color: #6f6e68; }
      `}</style>
    </div>
  );
}

function draw(m: MLMap, st: State) {
  const zones = Object.values(st.zones);
  (m.getSource('zones') as GeoJSONSource | undefined)?.setData(fc(zones.map((z) => ({
    type: 'Feature',
    properties: { color: PRESSURE_COLOR[z.pressure], label: `${z.name}  ${z.vansNow}/${z.capacity}` },
    geometry: { type: 'Polygon', coordinates: [circle(z.lon, z.lat, Math.max(z.radiusM, 45))] },
  }))));

  const links: GeoJSON.Feature[] = [];
  for (const c of Object.values(st.clashes)) {
    const v = st.vans[c.vehicleId], z = st.zones[c.zoneId];
    if (v && z) links.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[v.lon, v.lat], [z.lon, z.lat]] } });
  }
  (m.getSource('links') as GeoJSONSource | undefined)?.setData(fc(links));

  (m.getSource('spots') as GeoJSONSource | undefined)?.setData(fc(Object.values(st.spots).map((s) => ({
    type: 'Feature', properties: { vans: s.vans }, geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
  }))));
}
