import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect, useRef } from 'react';
import styles from './FridgeMap.module.css';

const markerIcon = L.icon({
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
});

const LOCATION_COORDS: Record<string, [number, number]> = {
  'Pharmacie centrale':    [33.5741, -7.5898],
  'Bloc operatoire':       [33.5735, -7.5905],
  'Laboratoire':           [33.5728, -7.5912],
  'Pediatrie':             [33.5748, -7.5890],
  'Urgences':              [33.5722, -7.5920],
  'Service non renseigne': [33.5738, -7.5900],
};

const DEFAULT_COORDS: [number, number] = [33.5738, -7.5900];

interface FridgeMapProps {
  location: string;
  label: string;
  latitude?: number | null;
  longitude?: number | null;
}

export default function FridgeMap({ location, label, latitude, longitude }: FridgeMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const coords: [number, number] =
    latitude != null && longitude != null
      ? [latitude, longitude]
      : LOCATION_COORDS[location] ?? DEFAULT_COORDS;

  useEffect(() => {
    if (!containerRef.current) return;

    const map = L.map(containerRef.current, { scrollWheelZoom: false }).setView(coords, 17);
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);

    L.marker(coords, { icon: markerIcon })
      .addTo(map)
      .bindPopup(`<strong>${label}</strong><br/>${location}`)
      .openPopup();

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.setView(coords, 17);
    mapRef.current.eachLayer((layer) => {
      if (layer instanceof L.Marker) mapRef.current!.removeLayer(layer);
    });
    L.marker(coords, { icon: markerIcon })
      .addTo(mapRef.current)
      .bindPopup(`<strong>${label}</strong><br/>${location}`)
      .openPopup();
  }, [location, label]);

  return <div ref={containerRef} className={styles.map} />;
}
