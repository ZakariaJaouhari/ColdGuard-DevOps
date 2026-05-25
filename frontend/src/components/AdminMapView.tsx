import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { Droplets, MapPin, Thermometer } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import api from '../api/axios';
import FridgeMap from './FridgeMap';
import ReadingChart from './ReadingChart';
import type { Reading, Refrigerator } from '../types';
import styles from './AdminMapView.module.css';

const LOCATION_COORDS: Record<string, [number, number]> = {
  'Pharmacie centrale':    [33.5741, -7.5898],
  'Bloc operatoire':       [33.5735, -7.5905],
  'Laboratoire':           [33.5728, -7.5912],
  'Pediatrie':             [33.5748, -7.5890],
  'Urgences':              [33.5722, -7.5920],
  'Service non renseigne': [33.5738, -7.5900],
};
const DEFAULT_COORDS: [number, number] = [33.5738, -7.5900];

function getCoords(fridge: Refrigerator): [number, number] {
  if (fridge.latitude != null && fridge.longitude != null) {
    return [fridge.latitude, fridge.longitude];
  }
  return LOCATION_COORDS[fridge.location] ?? DEFAULT_COORDS;
}

const STATUS_COLORS: Record<string, string> = {
  OK: '#00897b',
  WARNING: '#f57f17',
  CRITICAL: '#c62828',
  UNKNOWN: '#607d8b',
};

const STATUS_LABEL: Record<string, string> = {
  OK: 'Nominal',
  WARNING: 'Attention',
  CRITICAL: 'Critique',
  UNKNOWN: 'Inconnu',
};

function makeIcon(status: string) {
  const color = STATUS_COLORS[status] ?? STATUS_COLORS.UNKNOWN;
  const svg = encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 25 41" width="25" height="41">
      <path d="M12.5 0C5.6 0 0 5.6 0 12.5c0 9.4 12.5 28.5 12.5 28.5S25 21.9 25 12.5C25 5.6 19.4 0 12.5 0z"
        fill="${color}" stroke="white" stroke-width="1.5"/>
      <circle cx="12.5" cy="12.5" r="5" fill="white"/>
    </svg>`,
  );
  return L.icon({
    iconUrl: `data:image/svg+xml;charset=utf-8,${svg}`,
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
  });
}

interface Props {
  fridges: Refrigerator[];
}

export default function AdminMapView({ fridges }: Props) {
  const bigMapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.Marker[]>([]);

  const [selected, setSelected] = useState<Refrigerator | null>(null);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [loadingReadings, setLoadingReadings] = useState(false);

  useEffect(() => {
    if (!bigMapRef.current) return;
    const map = L.map(bigMapRef.current, { scrollWheelZoom: true }).setView(DEFAULT_COORDS, 16);
    mapInstanceRef.current = map;
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    fridges.forEach((fridge) => {
      const coords = getCoords(fridge);
      const marker = L.marker(coords, { icon: makeIcon(fridge.status) })
        .addTo(map)
        .bindPopup(
          `<div style="font-family:sans-serif;min-width:140px">
            <strong style="font-size:13px">${fridge.label}</strong>
            <div style="font-size:11px;color:#607d8b;margin-top:3px">${fridge.location}</div>
            <div style="margin-top:6px;font-size:12px">
              ${fridge.lastTemperature != null ? `🌡 ${fridge.lastTemperature.toFixed(1)} °C` : ''}
              &nbsp;
              ${fridge.lastHumidity != null ? `💧 ${fridge.lastHumidity.toFixed(1)} %` : ''}
            </div>
          </div>`,
        );
      marker.on('click', () => setSelected(fridge));
      markersRef.current.push(marker);
    });

    if (fridges.length > 0) {
      const bounds = L.latLngBounds(fridges.map(getCoords));
      map.fitBounds(bounds, { padding: [50, 50] });
    }
  }, [fridges]);

  useEffect(() => {
    if (!selected) return;
    setLoadingReadings(true);
    setReadings([]);
    api
      .get<Reading[]>(`/fridges/${selected.deviceId}/readings?limit=80`)
      .then((res) => setReadings(res.data))
      .catch(() => setReadings([]))
      .finally(() => setLoadingReadings(false));
  }, [selected?.deviceId]);

  return (
    <div className={styles.wrap}>
      <div ref={bigMapRef} className={styles.bigMap} />

      {!selected && (
        <div className={styles.hint}>
          Cliquez sur un marqueur pour afficher les détails du réfrigérateur
        </div>
      )}

      {selected && (
        <div className={styles.panels}>
          {/* Panel 1 — Info */}
          <div className={styles.panel}>
            <div className={styles.infoTop}>
              <span className={`${styles.statusDot} ${styles[`dot_${selected.status.toLowerCase()}`]}`} />
              <div className={styles.infoName}>{selected.label}</div>
              <span className={`${styles.badge} ${styles[`status_${selected.status.toLowerCase()}`]}`}>
                {STATUS_LABEL[selected.status] ?? selected.status}
              </span>
            </div>

            <div className={styles.infoLocation}>
              <MapPin size={13} strokeWidth={2.5} />
              {selected.location}
            </div>

            <div className={styles.metricRow}>
              <div className={`${styles.metricBlock} ${styles.metricTemp}`}>
                <Thermometer size={20} strokeWidth={2} />
                <span className={styles.metricValue}>
                  {selected.lastTemperature != null
                    ? `${selected.lastTemperature.toFixed(1)}°C`
                    : '—'}
                </span>
                <span className={styles.metricLabel}>Température</span>
                <span className={styles.metricHint}>
                  {selected.minTemperature}° – {selected.maxTemperature}°C
                </span>
              </div>

              <div className={`${styles.metricBlock} ${styles.metricHum}`}>
                <Droplets size={20} strokeWidth={2} />
                <span className={styles.metricValue}>
                  {selected.lastHumidity != null
                    ? `${selected.lastHumidity.toFixed(1)}%`
                    : '—'}
                </span>
                <span className={styles.metricLabel}>Humidité</span>
                <span className={styles.metricHint}>{selected.deviceId}</span>
              </div>
            </div>
          </div>

          {/* Panel 2 — Chart */}
          <div className={styles.panel}>
            <div className={styles.panelHeader}>
              <span className={styles.panelTitle}>Température / Humidité</span>
            </div>
            <div className={styles.chartArea}>
              {loadingReadings ? (
                <span className={styles.dimText}>Chargement...</span>
              ) : readings.length === 0 ? (
                <span className={styles.dimText}>Aucune donnée disponible</span>
              ) : (
                <ReadingChart readings={readings} fridge={selected} height={200} />
              )}
            </div>
          </div>

          {/* Panel 3 — Mini-map */}
          <div className={styles.panel}>
            <div className={styles.panelHeader}>
              <span className={styles.panelTitle}>Position</span>
            </div>
            <div className={styles.miniMapWrap}>
              <FridgeMap
                key={selected.deviceId}
                location={selected.location}
                label={selected.label}
                latitude={selected.latitude}
                longitude={selected.longitude}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
