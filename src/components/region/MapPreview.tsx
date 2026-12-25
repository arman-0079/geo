import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface MapPreviewProps {
  latitude: number;
  longitude: number;
  label?: string;
  onSelectCoordinates?: (lat: number, lng: number) => void;
}

export default function MapPreview({
  latitude,
  longitude,
  label,
  onSelectCoordinates,
}: MapPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const onSelectRef = useRef(onSelectCoordinates);
  onSelectRef.current = onSelectCoordinates;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [latitude, longitude],
      zoom: 9,
      scrollWheelZoom: false,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const marker = L.circleMarker([latitude, longitude], {
      radius: 9,
      color: '#438BFF',
      weight: 2.5,
      fillColor: '#438BFF',
      fillOpacity: 0.35,
    }).addTo(map);

    if (label) {
      marker.bindTooltip(label, { direction: 'top', offset: [0, -8] });
    }

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (onSelectRef.current) {
        const lat = Number(e.latlng.lat.toFixed(4));
        const lng = Number(e.latlng.lng.toFixed(4));
        onSelectRef.current(lat, lng);
      }
    });

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    const safeLat = Number.isFinite(latitude) ? Math.max(-90, Math.min(90, latitude)) : 0;
    const safeLng = Number.isFinite(longitude) ? Math.max(-180, Math.min(180, longitude)) : 0;
    marker.setLatLng([safeLat, safeLng]);
    if (label) {
      marker.unbindTooltip();
      marker.bindTooltip(label, { direction: 'top', offset: [0, -8] });
    }
    map.setView([safeLat, safeLng], map.getZoom(), { animate: true });
  }, [latitude, longitude, label]);

  return (
    <div className="relative rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
      <div ref={containerRef} className="w-full h-[280px] sm:h-[320px]" />
      <div className="absolute bottom-2.5 left-2.5 z-[400] px-2.5 py-1 rounded-md bg-[var(--bg-main)]/85 border border-[var(--border-subtle)] text-[11px] font-mono tabular-nums text-[var(--text-primary)] pointer-events-none">
        Virtual GPS: {latitude.toFixed(4)}, {longitude.toFixed(4)}
      </div>
    </div>
  );
}
