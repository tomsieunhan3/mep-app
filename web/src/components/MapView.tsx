/** Bản đồ (Leaflet + OpenStreetMap): vị trí chấm công và bán kính. Tải riêng khi cần (lazy). */
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export type MapSite = { id: string; name: string; lat: number; lng: number; r: number };
const pin = (on: boolean) => L.divIcon({ className: '', iconSize: [22, 22], iconAnchor: [11, 11], html: `<div style="width:22px;height:22px;border-radius:50%;border:3px solid #fff;background:${on ? '#2563eb' : '#64748b'};box-shadow:0 1px 5px #0007"></div>` });

export default function MapView({ sites, active, me, focus, onMove, onPick, className }: {
  /** tăng số này để căn bản đồ về vị trí đang chọn */ focus?: number;
  sites: MapSite[]; active?: string; me?: { lat: number; lng: number; acc: number } | null; onMove?: (id: string, lat: number, lng: number) => void; onPick?: (lat: number, lng: number) => void; className?: string;
}) {
  const box = useRef<HTMLDivElement>(null), map = useRef<L.Map>(), layer = useRef<L.LayerGroup>(), cb = useRef({ onMove, onPick }), fitKey = useRef('');
  cb.current = { onMove, onPick };
  useEffect(() => {
    const m = L.map(box.current!, { zoomControl: true, attributionControl: true }).setView([21.03, 105.85], 12);
    const road = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, maxNativeZoom: 18, attribution: 'Ảnh vệ tinh © Esri, Maxar, Earthstar Geographics' });
    L.control.layers({ 'Bản đồ': road, 'Ảnh vệ tinh': sat }, undefined, { collapsed: false }).addTo(m);
    m.on('click', (e) => cb.current.onPick?.(e.latlng.lat, e.latlng.lng));
    layer.current = L.layerGroup().addTo(m); map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize()); ro.observe(box.current!);
    return () => { ro.disconnect(); m.remove(); };
  }, []);
  useEffect(() => {
    const m = map.current, g = layer.current; if (!m || !g) return; g.clearLayers();
    const b = L.latLngBounds([]);
    sites.forEach((s) => {
      const on = !active || s.id === active, c = L.circle([s.lat, s.lng], { radius: s.r, color: on ? '#2563eb' : '#94a3b8', weight: 2, fillOpacity: 0.12, interactive: false }).addTo(g);
      const mk = L.marker([s.lat, s.lng], { icon: pin(on), draggable: !!onMove }).bindTooltip(document.createTextNode(s.name || 'Vị trí') as any, { direction: 'top', offset: [0, -10] }).addTo(g);
      mk.on('drag', () => c.setLatLng(mk.getLatLng())); mk.on('dragend', () => { const p = mk.getLatLng(); cb.current.onMove?.(s.id, p.lat, p.lng); });
      if (on) b.extend(L.latLng(s.lat, s.lng).toBounds(s.r * 2));
    });
    if (me) { L.circle([me.lat, me.lng], { radius: me.acc, color: '#f97316', weight: 1, fillOpacity: 0.1, interactive: false }).addTo(g); L.circleMarker([me.lat, me.lng], { radius: 7, color: '#fff', weight: 2, fillColor: '#f97316', fillOpacity: 1 }).bindTooltip('Bạn đang ở đây').addTo(g); b.extend([me.lat, me.lng]); }
    // chỉ căn lại khung nhìn khi đổi vị trí đang chọn / số vị trí / lần đầu có định vị, không giật khi đang kéo
    const k = `${active}|${sites.length}|${!!me}|${focus}`;
    if (b.isValid() && k !== fitKey.current) { fitKey.current = k; m.fitBounds(b, { padding: [24, 24], maxZoom: 18, animate: false }); }
  }, [JSON.stringify(sites), active, focus, me?.lat, me?.lng, me?.acc]);
  return <div ref={box} className={`isolate z-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${className ?? 'h-72'}`} />;
}
