import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Bell, Droplets, FlaskConical, Phone, Snowflake, Thermometer, X } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import FridgeMap from '../components/FridgeMap';
import Header from '../components/Header';
import MetricCard from '../components/MetricCard';
import ReadingChart from '../components/ReadingChart';
import Sidebar from '../components/Sidebar';
import { logout } from '../features/auth/authSlice';
import { useAppDispatch, useAppSelector } from '../hooks/redux';
import { useHospitalData } from '../hooks/useHospitalData';
import type { AlertItem, AlertStatus } from '../types';
import styles from './Dashboard.module.css';

const STATUS_LABELS: Record<AlertStatus, string> = {
  ACTIVE: 'Active',
  IN_PROGRESS: 'En cours',
  RESOLVED: 'Résolue',
};

const STATUS_STYLE: Record<AlertStatus, string> = {
  ACTIVE: styles.statusActive,
  IN_PROGRESS: styles.statusInProgress,
  RESOLVED: styles.statusResolved,
};

export default function Dashboard() {
  const { deviceId } = useParams();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const currentUser = useAppSelector((state) => state.auth.user);
  const userRole = currentUser?.role;
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const [resolveModalAlert, setResolveModalAlert] = useState<AlertItem | null>(null);
  const [resolveNote, setResolveNote] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const {
    fridges,
    readings,
    history,
    alerts,
    selectedDeviceId,
    selectedFridge,
    loading,
    error,
    resolveAlert,
    startIntervention,
  } = useHospitalData(deviceId);

  useEffect(() => {
    if (!deviceId && selectedDeviceId) {
      navigate(`/fridges/${selectedDeviceId}`, { replace: true });
    }
  }, [deviceId, navigate, selectedDeviceId]);

  const metrics = useMemo(() => {
    const activeAlerts = alerts.length;
    const critical = fridges.filter((fridge) => fridge.status === 'CRITICAL').length;
    const averageTemperature = fridges.length
      ? fridges.reduce((sum, fridge) => sum + (fridge.lastTemperature ?? 0), 0) / fridges.length
      : 0;
    return { activeAlerts, critical, averageTemperature };
  }, [alerts.length, fridges]);

  const handleResolve = useCallback(async () => {
    if (!resolveModalAlert) return;
    setActionLoading(true);
    try {
      await resolveAlert(resolveModalAlert.id, resolveNote);
      setResolveModalAlert(null);
      setResolveNote('');
    } finally {
      setActionLoading(false);
    }
  }, [resolveAlert, resolveModalAlert, resolveNote]);

  function renderAlertAction(alert: AlertItem) {
    const status = alert.status ?? 'ACTIVE';

    if (userRole === 'admin') {
      return (
        <span className={`${styles.statusBadge} ${STATUS_STYLE[status] ?? ''}`}>
          {STATUS_LABELS[status]}
          {status === 'IN_PROGRESS' && alert.assignedToName && ` — ${alert.assignedToName}`}
        </span>
      );
    }

    const isMyAlert = alert.assignedToId === Number(currentUser?.id);

    if (status === 'ACTIVE') {
      return (
        <button className={styles.btnStart} onClick={() => startIntervention(alert.id)}>
          Prendre en charge
        </button>
      );
    }
    if (status === 'IN_PROGRESS') {
      if (isMyAlert) {
        return (
          <button
            className={styles.btnResolve}
            onClick={() => { setResolveModalAlert(alert); setResolveNote(''); }}
          >
            Résoudre
          </button>
        );
      }
      return (
        <span className={`${styles.statusBadge} ${styles.statusInProgress}`}>
          En cours{alert.assignedToName && ` — ${alert.assignedToName}`}
        </span>
      );
    }
    return null;
  }

  return (
    <div className={styles.shell}>
      <Header
        userRole={userRole}
        onMenuClick={() => setSidebarOpen((open) => !open)}
        onLogout={() => dispatch(logout())}
      />

      <div className={styles.workspace}>
        <Sidebar fridges={fridges} isOpen={sidebarOpen} />

        <main className={styles.main}>
          {error && <div className={styles.error}>{error}</div>}

          <section className={styles.hero}>
            <p className={styles.eyebrow}>Surveillance IoT MQTT</p>
            <h2>{selectedFridge?.label ?? 'Aucun refrigerateur selectionne'}</h2>
            <span className={styles.heroLocation}>{selectedFridge?.location ?? 'En attente des donnees du backend'}</span>
            {(selectedFridge?.hospitalPhone || selectedFridge?.controleurPhone) && (
              <div className={styles.heroContacts}>
                {selectedFridge.hospitalPhone && (
                  <span className={styles.heroContact}>
                    <Phone size={13} aria-hidden />
                    <span>Responsable&nbsp;: {selectedFridge.hospitalPhone}</span>
                  </span>
                )}
                {selectedFridge.controleurPhone && (
                  <span className={styles.heroContact}>
                    <Phone size={13} aria-hidden />
                    <span>Technicien&nbsp;: {selectedFridge.controleurPhone}</span>
                  </span>
                )}
              </div>
            )}
          </section>

          <div className={styles.metricsWithMap}>
            <div className={styles.metricsGrid}>
              <MetricCard
                label="Temperature"
                value={selectedFridge?.lastTemperature != null ? `${selectedFridge.lastTemperature.toFixed(1)} C` : '--'}
                hint={`Plage cible ${selectedFridge?.minTemperature ?? 2} C - ${selectedFridge?.maxTemperature ?? 8} C`}
                tone={selectedFridge?.status === 'CRITICAL' ? 'red' : selectedFridge?.status === 'WARNING' ? 'amber' : 'teal'}
                icon={Thermometer}
              />
              <MetricCard
                label="Humidite"
                value={selectedFridge?.lastHumidity != null ? `${selectedFridge.lastHumidity.toFixed(0)}%` : '--'}
                hint="Mesure DHT22 depuis ESP32"
                tone="blue"
                icon={Droplets}
              />
              <MetricCard
                label="Alertes"
                value={metrics.activeAlerts.toString()}
                hint={`${metrics.critical} equipement(s) critique(s)`}
                tone={metrics.activeAlerts > 0 ? 'red' : 'teal'}
                icon={Bell}
              />
              <MetricCard
                label="Moyenne parc"
                value={`${metrics.averageTemperature.toFixed(1)} C`}
                hint={`${fridges.length} equipement(s) suivis`}
                tone="amber"
                icon={Snowflake}
              />
            </div>
            {selectedFridge && (
              <FridgeMap
                location={selectedFridge.location}
                label={selectedFridge.label}
                latitude={selectedFridge.latitude}
                longitude={selectedFridge.longitude}
              />
            )}
          </div>

          <section className={styles.grid}>
            <div className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h3>Courbe temperature / humidite</h3>
                  <p>{readings.length} mesures recentes</p>
                </div>
                <FlaskConical size={22} />
              </div>
              {loading ? <div className={styles.placeholder}>Chargement...</div> : <ReadingChart readings={readings} fridge={selectedFridge} />}
            </div>

            <div className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h3>Alertes actives</h3>
                  <p>Temperature et integrite froide</p>
                </div>
                <AlertTriangle size={22} />
              </div>

              <div className={styles.alerts}>
                {alerts.length === 0 && <div className={styles.empty}>Aucune alerte active.</div>}
                {alerts.map((alert) => (
                  <article key={alert.id} className={`${styles.alert} ${styles[alert.type === 'TEMPERATURE_TREND' ? 'temperature_trend' : alert.severity.toLowerCase()]}`}>
                    <div className={styles.alertContent}>
                      {alert.type === 'TEMPERATURE_TREND' && (
                        <span className={styles.predBadge}>Prédictif</span>
                      )}
                      <strong>{alert.deviceId}</strong>
                      <p>{alert.message}</p>
                      <small>{new Date(alert.createdAt).toLocaleString('fr-FR')}</small>
                    </div>
                    <div className={styles.alertAction}>
                      {renderAlertAction(alert)}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h3>Historique des mesures</h3>
                <p>Mesures stockees en base depuis le flux MQTT</p>
              </div>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Device</th>
                    <th>Temperature</th>
                    <th>Humidite</th>
                    <th>Batterie</th>
                  </tr>
                </thead>
                <tbody>
                  {history.slice(-10).reverse().map((reading) => (
                    <tr key={reading.id}>
                      <td>{new Date(reading.recordedAt).toLocaleString('fr-FR')}</td>
                      <td>{reading.deviceId}</td>
                      <td>{reading.temperature.toFixed(1)} C</td>
                      <td>{reading.humidity.toFixed(0)}%</td>
                      <td>{reading.battery}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </main>
      </div>

      {/* Modal Résoudre */}
      {resolveModalAlert && (
        <div className={styles.modalOverlay} onClick={() => setResolveModalAlert(null)}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <div>
                <h3>Résoudre l'alerte</h3>
                <p className={styles.modalSub}>{resolveModalAlert.deviceId} — {resolveModalAlert.message}</p>
              </div>
              <button className={styles.closeBtn} onClick={() => setResolveModalAlert(null)}>
                <X size={18} />
              </button>
            </div>
            <div className={styles.modalBody}>
              <label className={styles.field}>
                <span>Note d'intervention <em>(10 caractères min.)</em></span>
                <textarea
                  className={styles.noteTextarea}
                  value={resolveNote}
                  onChange={(e) => setResolveNote(e.target.value)}
                  placeholder="Décrivez l'intervention réalisée : cause du problème, action effectuée, état après intervention..."
                  rows={4}
                />
              </label>
            </div>
            <div className={styles.modalFooter}>
              <button className={styles.cancelBtn} onClick={() => setResolveModalAlert(null)}>Annuler</button>
              <button
                className={styles.saveBtn}
                onClick={handleResolve}
                disabled={resolveNote.trim().length < 10 || actionLoading}
              >
                {actionLoading ? 'Résolution...' : 'Marquer comme résolu'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
