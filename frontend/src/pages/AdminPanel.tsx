import { useEffect, useState } from 'react';
import { AlertTriangle, Bell, CheckCircle, Clock, LineChart, Map, Phone, Plus, Save, Settings, Thermometer, Users, X } from 'lucide-react';

import api from '../api/axios';
import AdminMapView from '../components/AdminMapView';
import Header from '../components/Header';
import ReadingChart from '../components/ReadingChart';
import { logout } from '../features/auth/authSlice';
import { useAppDispatch } from '../hooks/redux';
import type { AlertItem, AlertStatus, Reading, Refrigerator, User } from '../types';
import styles from './AdminPanel.module.css';

type ActiveSection = 'controleurs' | 'refrigerators' | 'alerts' | 'map' | 'history';
type HistoryPeriod = '24h' | '7d' | '30d';

interface TechForm {
  name: string;
  email: string;
  password: string;
  fridgeIds: string[];
}

const EMPTY_FORM: TechForm = { name: '', email: '', password: '', fridgeIds: [] };

const STATUS_LABELS: Record<AlertStatus, string> = {
  ACTIVE: 'Active',
  IN_PROGRESS: 'En cours',
  RESOLVED: 'Résolue',
};

function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h${minutes % 60 > 0 ? ` ${minutes % 60}min` : ''}`;
}

export default function AdminPanel() {
  const dispatch = useAppDispatch();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeSection, setActiveSection] = useState<ActiveSection>('controleurs');

  const [users, setUsers] = useState<User[]>([]);
  const [fridges, setFridges] = useState<Refrigerator[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editFridgeIds, setEditFridgeIds] = useState<string[]>([]);
  const [form, setForm] = useState<TechForm>(EMPTY_FORM);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingFridgeId, setEditingFridgeId] = useState<string | null>(null);
  const [fridgeForm, setFridgeForm] = useState({
    label: '', location: '', minTemperature: '', maxTemperature: '', latitude: '', longitude: '',
    hospitalPhone: '', controleurPhone: '',
  });

  // Alerts section state
  const [activeAlerts, setActiveAlerts] = useState<AlertItem[]>([]);
  const [resolvedAlerts, setResolvedAlerts] = useState<AlertItem[]>([]);
  const [alertsLoading, setAlertsLoading] = useState(false);

  // History section state
  const [historyFridgeId, setHistoryFridgeId] = useState<string>('');
  const [historyPeriod, setHistoryPeriod] = useState<HistoryPeriod>('24h');
  const [historyReadings, setHistoryReadings] = useState<Reading[]>([]);

  const [historyLoading, setHistoryLoading] = useState(false);

  const controleurs = users.filter((u) => u.role === 'controleur');

  useEffect(() => {
    Promise.all([
      api.get<User[]>('/users'),
      api.get<Refrigerator[]>('/fridges'),
    ]).then(([usersRes, fridgesRes]) => {
      setUsers(usersRes.data);
      setFridges(fridgesRes.data);
      if (fridgesRes.data.length > 0) {
        setHistoryFridgeId((prev) => prev || fridgesRes.data[0].deviceId);
      }
    }).catch(() => setError('Impossible de charger les données'));
  }, []);

  useEffect(() => {
    if (activeSection !== 'alerts') return;
    setAlertsLoading(true);
    Promise.all([
      api.get<AlertItem[]>('/alerts?resolved=false'),
      api.get<AlertItem[]>('/alerts?resolved=true'),
    ]).then(([activeRes, resolvedRes]) => {
      setActiveAlerts(activeRes.data);
      setResolvedAlerts(resolvedRes.data.slice(0, 20));
    }).catch(() => setError('Impossible de charger les alertes'))
      .finally(() => setAlertsLoading(false));
  }, [activeSection]);

  useEffect(() => {
    if (activeSection !== 'history') return;
    if (!historyFridgeId) return;
    setHistoryLoading(true);
    const periodMs: Record<HistoryPeriod, number> = { '24h': 86400000, '7d': 604800000, '30d': 2592000000 };
    const from = new Date(Date.now() - periodMs[historyPeriod]).toISOString();
    const params = new URLSearchParams({ from, deviceId: historyFridgeId });
    api.get<Reading[]>(`/history?${params}`)
      .then((res) => setHistoryReadings(res.data))
      .catch(() => setError('Impossible de charger l\'historique'))
      .finally(() => setHistoryLoading(false));
  }, [activeSection, historyFridgeId, historyPeriod]);

  const techStats = controleurs.map((tech) => {
    const resolved = resolvedAlerts.filter((a) => a.resolvedById === Number(tech.id));
    const withTimes = resolved.filter((a) => a.assignedAt && a.resolvedAt);
    const avgMs = withTimes.length > 0
      ? withTimes.reduce((sum, a) => sum + (new Date(a.resolvedAt!).getTime() - new Date(a.assignedAt!).getTime()), 0) / withTimes.length
      : 0;
    return { tech, count: resolved.length, avgMs };
  });

  function toggleFridgeInForm(deviceId: string) {
    setForm((f) => ({
      ...f,
      fridgeIds: f.fridgeIds.includes(deviceId)
        ? f.fridgeIds.filter((id) => id !== deviceId)
        : [...f.fridgeIds, deviceId],
    }));
  }

  function toggleFridgeInEdit(deviceId: string) {
    setEditFridgeIds((ids) =>
      ids.includes(deviceId) ? ids.filter((id) => id !== deviceId) : [...ids, deviceId],
    );
  }

  async function handleCreateControleur() {
    if (!form.name || !form.email || !form.password) return;
    setSaving(true);
    setError(null);
    try {
      const { data } = await api.post<User>('/users', {
        name: form.name,
        email: form.email,
        password: form.password,
        role: 'controleur',
        assignedFridgeIds: form.fridgeIds,
      });
      setUsers((prev) => [...prev, data]);
      setForm(EMPTY_FORM);
      setShowForm(false);
    } catch {
      setError('Erreur lors de la création du contrôleur');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveFridges(userId: string) {
    setSaving(true);
    setError(null);
    try {
      const { data } = await api.put<User>(`/users/${userId}/fridges`, { fridgeIds: editFridgeIds });
      setUsers((prev) => prev.map((u) => (u.id === userId ? data : u)));
      setEditingId(null);
    } catch {
      setError('Erreur lors de la mise à jour');
    } finally {
      setSaving(false);
    }
  }

  function startEdit(user: User) {
    setEditingId(user.id);
    setEditFridgeIds(user.assignedFridgeIds ?? []);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditFridgeIds([]);
  }

  function fridgeLabel(deviceId: string) {
    return fridges.find((f) => f.deviceId === deviceId)?.label ?? deviceId;
  }

  function startEditFridge(fridge: Refrigerator) {
    setEditingFridgeId(fridge.deviceId);
    setFridgeForm({
      label: fridge.label,
      location: fridge.location,
      minTemperature: String(fridge.minTemperature),
      maxTemperature: String(fridge.maxTemperature),
      latitude: fridge.latitude != null ? String(fridge.latitude) : '',
      longitude: fridge.longitude != null ? String(fridge.longitude) : '',
      hospitalPhone: fridge.hospitalPhone ?? '',
      controleurPhone: fridge.controleurPhone ?? '',
    });
  }

  async function handleSaveFridge(deviceId: string) {
    setSaving(true);
    setError(null);
    try {
      const { data } = await api.put<Refrigerator>(`/fridges/${deviceId}`, {
        label: fridgeForm.label,
        location: fridgeForm.location,
        minTemperature: parseFloat(fridgeForm.minTemperature) || null,
        maxTemperature: parseFloat(fridgeForm.maxTemperature) || null,
        latitude: fridgeForm.latitude !== '' ? parseFloat(fridgeForm.latitude) : null,
        longitude: fridgeForm.longitude !== '' ? parseFloat(fridgeForm.longitude) : null,
        hospitalPhone: fridgeForm.hospitalPhone || null,
        controleurPhone: fridgeForm.controleurPhone || null,
      });
      setFridges((prev) => prev.map((f) => (f.deviceId === deviceId ? data : f)));
      setEditingFridgeId(null);
    } catch {
      setError('Erreur lors de la mise à jour du réfrigérateur');
    } finally {
      setSaving(false);
    }
  }

  const activeCount = activeAlerts.filter((a) => (a.status ?? 'ACTIVE') === 'ACTIVE').length;
  const inProgressCount = activeAlerts.filter((a) => a.status === 'IN_PROGRESS').length;

  return (
    <div className={styles.shell}>
      <Header
        mode="admin"
        onMenuClick={() => setSidebarOpen((o) => !o)}
        onLogout={() => dispatch(logout())}
      />

      <div className={styles.workspace}>
        <aside className={`${styles.sidebar} ${sidebarOpen ? styles.open : styles.closed}`}>
          <div className={styles.sidebarTitle}>
            <Settings size={16} />
            Administration
          </div>
          <nav className={styles.sidebarNav}>
            <button
              className={`${styles.navItem} ${activeSection === 'controleurs' ? styles.navActive : ''}`}
              onClick={() => setActiveSection('controleurs')}
            >
              <Users size={18} />
              Contrôleurs
              <span className={styles.navBadge}>{controleurs.length}</span>
            </button>
            <button
              className={`${styles.navItem} ${activeSection === 'refrigerators' ? styles.navActive : ''}`}
              onClick={() => setActiveSection('refrigerators')}
            >
              <Thermometer size={18} />
              Réfrigérateurs
              <span className={styles.navBadge}>{fridges.length}</span>
            </button>
            <button
              className={`${styles.navItem} ${activeSection === 'alerts' ? styles.navActive : ''}`}
              onClick={() => setActiveSection('alerts')}
            >
              <Bell size={18} />
              Suivi alertes
              {activeAlerts.length > 0 && (
                <span className={`${styles.navBadge} ${styles.navBadgeAlert}`}>{activeAlerts.length}</span>
              )}
            </button>
            <button
              className={`${styles.navItem} ${activeSection === 'map' ? styles.navActive : ''}`}
              onClick={() => setActiveSection('map')}
            >
              <Map size={18} />
              Carte
            </button>
            <button
              className={`${styles.navItem} ${activeSection === 'history' ? styles.navActive : ''}`}
              onClick={() => setActiveSection('history')}
            >
              <LineChart size={18} />
              Historique
            </button>
          </nav>
        </aside>

        <main className={`${styles.main} ${activeSection === 'map' ? styles.mainMap : ''}`}>
          {error && <div className={styles.error}>{error}</div>}

          {/* ── CONTRÔLEURS ── */}
          {activeSection === 'controleurs' && (
            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>Contrôleurs</h2>
                  <p>{controleurs.length} compte(s) contrôleur</p>
                </div>
                <button className={styles.addBtn} onClick={() => { setShowForm((v) => !v); setForm(EMPTY_FORM); }}>
                  <Plus size={18} />
                  Nouveau contrôleur
                </button>
              </div>

              {showForm && (
                <div className={styles.createCard}>
                  <div className={styles.createCardHeader}>
                    <h3>Créer un contrôleur</h3>
                    <button className={styles.closeBtn} onClick={() => setShowForm(false)}><X size={18} /></button>
                  </div>
                  <div className={styles.formGrid}>
                    <label className={styles.field}>
                      <span>Nom complet</span>
                      <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ex: Contrôleur Bloc B" />
                    </label>
                    <label className={styles.field}>
                      <span>Email</span>
                      <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="tech@hospital.com" />
                    </label>
                    <label className={styles.field}>
                      <span>Mot de passe</span>
                      <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="••••••••" />
                    </label>
                  </div>
                  <div className={styles.fridgeSection}>
                    <p className={styles.fridgeSectionTitle}>Réfrigérateurs assignés</p>
                    <div className={styles.fridgeGrid}>
                      {fridges.map((fridge) => (
                        <label key={fridge.deviceId} className={`${styles.fridgeCheck} ${form.fridgeIds.includes(fridge.deviceId) ? styles.checked : ''}`}>
                          <input
                            type="checkbox"
                            checked={form.fridgeIds.includes(fridge.deviceId)}
                            onChange={() => toggleFridgeInForm(fridge.deviceId)}
                          />
                          <div>
                            <strong>{fridge.label}</strong>
                            <small>{fridge.location}</small>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className={styles.formActions}>
                    <button className={styles.cancelBtn} onClick={() => setShowForm(false)}>Annuler</button>
                    <button className={styles.saveBtn} onClick={handleCreateControleur} disabled={saving || !form.name || !form.email || !form.password}>
                      <Save size={16} />
                      {saving ? 'Création...' : 'Créer'}
                    </button>
                  </div>
                </div>
              )}

              <div className={styles.techList}>
                {controleurs.length === 0 && !showForm && (
                  <div className={styles.empty}>Aucun contrôleur. Créez-en un avec le bouton ci-dessus.</div>
                )}
                {controleurs.map((tech) => (
                  <div key={tech.id} className={styles.techCard}>
                    <div className={styles.techCardHeader}>
                      <div className={styles.techInfo}>
                        <strong>{tech.name}</strong>
                        <span className={styles.email}>{tech.email}</span>
                        <span className={styles.roleBadge}>Contrôleur</span>
                      </div>
                      {editingId !== tech.id && (
                        <button className={styles.editBtn} onClick={() => startEdit(tech)}>
                          Modifier les accès
                        </button>
                      )}
                    </div>
                    {editingId === tech.id ? (
                      <div className={styles.editBlock}>
                        <p className={styles.fridgeSectionTitle}>Sélectionner les réfrigérateurs accessibles</p>
                        <div className={styles.fridgeGrid}>
                          {fridges.map((fridge) => (
                            <label key={fridge.deviceId} className={`${styles.fridgeCheck} ${editFridgeIds.includes(fridge.deviceId) ? styles.checked : ''}`}>
                              <input
                                type="checkbox"
                                checked={editFridgeIds.includes(fridge.deviceId)}
                                onChange={() => toggleFridgeInEdit(fridge.deviceId)}
                              />
                              <div>
                                <strong>{fridge.label}</strong>
                                <small>{fridge.location}</small>
                              </div>
                            </label>
                          ))}
                        </div>
                        <div className={styles.editActions}>
                          <button className={styles.cancelBtn} onClick={cancelEdit}>Annuler</button>
                          <button className={styles.saveBtn} onClick={() => handleSaveFridges(tech.id)} disabled={saving}>
                            <Save size={16} />
                            {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className={styles.assignedList}>
                        {(tech.assignedFridgeIds ?? []).length === 0
                          ? <span className={styles.noFridges}>Aucun réfrigérateur assigné</span>
                          : (tech.assignedFridgeIds ?? []).map((id) => (
                            <span key={id} className={styles.fridgeChip}>{fridgeLabel(id)}</span>
                          ))
                        }
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* ── RÉFRIGÉRATEURS ── */}
          {activeSection === 'refrigerators' && (
            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>Réfrigérateurs</h2>
                  <p>{fridges.length} équipement(s) enregistré(s)</p>
                </div>
              </div>
              <div className={styles.techList}>
                {fridges.map((fridge) => (
                  <div key={fridge.deviceId} className={styles.techCard}>
                    <div className={styles.techCardHeader}>
                      <div className={styles.techInfo}>
                        <strong>{fridge.label}</strong>
                        <span className={styles.email}>{fridge.deviceId}</span>
                        <span className={styles.roleBadge}>{fridge.location}</span>
                        <span className={styles.roleBadge}>{fridge.minTemperature}°C – {fridge.maxTemperature}°C</span>
                        {fridge.latitude != null && fridge.longitude != null
                          ? <span className={styles.roleBadge}>📍 {fridge.latitude.toFixed(4)}, {fridge.longitude.toFixed(4)}</span>
                          : <span className={styles.roleBadge}>Position non définie</span>
                        }
                        {fridge.hospitalPhone && (
                          <span className={styles.phoneBadge}>
                            <Phone size={12} aria-hidden />
                            Responsable&nbsp;: {fridge.hospitalPhone}
                          </span>
                        )}
                        {fridge.controleurPhone && (
                          <span className={styles.phoneBadge}>
                            <Phone size={12} aria-hidden />
                            Technicien&nbsp;: {fridge.controleurPhone}
                          </span>
                        )}
                      </div>
                      {editingFridgeId !== fridge.deviceId && (
                        <button className={styles.editBtn} onClick={() => startEditFridge(fridge)}>
                          Modifier
                        </button>
                      )}
                    </div>
                    {editingFridgeId === fridge.deviceId && (
                      <div className={styles.editBlock}>
                        <div className={styles.formGrid}>
                          <label className={styles.field}>
                            <span>Nom</span>
                            <input value={fridgeForm.label} onChange={(e) => setFridgeForm((f) => ({ ...f, label: e.target.value }))} placeholder="Ex: Frigo Bloc A" />
                          </label>
                          <label className={styles.field}>
                            <span>Service / Localisation</span>
                            <input value={fridgeForm.location} onChange={(e) => setFridgeForm((f) => ({ ...f, location: e.target.value }))} placeholder="Ex: Bloc opératoire" />
                          </label>
                          <label className={styles.field}>
                            <span>Température min (°C)</span>
                            <input type="number" step="0.1" value={fridgeForm.minTemperature} onChange={(e) => setFridgeForm((f) => ({ ...f, minTemperature: e.target.value }))} placeholder="2" />
                          </label>
                          <label className={styles.field}>
                            <span>Température max (°C)</span>
                            <input type="number" step="0.1" value={fridgeForm.maxTemperature} onChange={(e) => setFridgeForm((f) => ({ ...f, maxTemperature: e.target.value }))} placeholder="8" />
                          </label>
                          <label className={styles.field}>
                            <span>Latitude GPS</span>
                            <input type="number" step="0.0001" value={fridgeForm.latitude} onChange={(e) => setFridgeForm((f) => ({ ...f, latitude: e.target.value }))} placeholder="Ex: 33.5741" />
                          </label>
                          <label className={styles.field}>
                            <span>Longitude GPS</span>
                            <input type="number" step="0.0001" value={fridgeForm.longitude} onChange={(e) => setFridgeForm((f) => ({ ...f, longitude: e.target.value }))} placeholder="Ex: -7.5898" />
                          </label>
                          <label className={styles.field}>
                            <span>Téléphone responsable</span>
                            <input type="tel" value={fridgeForm.hospitalPhone} onChange={(e) => setFridgeForm((f) => ({ ...f, hospitalPhone: e.target.value }))} placeholder="Ex: +212 5xx-xxxxxx" />
                          </label>
                          <label className={styles.field}>
                            <span>Téléphone Technicien</span>
                            <input type="tel" value={fridgeForm.controleurPhone} onChange={(e) => setFridgeForm((f) => ({ ...f, controleurPhone: e.target.value }))} placeholder="Ex: +212 6xx-xxxxxx" />
                          </label>
                        </div>
                        <div className={styles.editActions}>
                          <button className={styles.cancelBtn} onClick={() => setEditingFridgeId(null)}>Annuler</button>
                          <button
                            className={styles.saveBtn}
                            onClick={() => handleSaveFridge(fridge.deviceId)}
                            disabled={saving || !fridgeForm.label || !fridgeForm.location}
                          >
                            <Save size={16} />
                            {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* ── CARTE ── */}
          {activeSection === 'map' && (
            <AdminMapView fridges={fridges} />
          )}

          {/* ── HISTORIQUE ── */}
          {activeSection === 'history' && (
            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>Historique des relevés</h2>
                  <p>Courbes de température et humidité par réfrigérateur</p>
                </div>
              </div>

              <div className={styles.historyControls}>
                <div className={styles.historySelectWrap}>
                  <label className={styles.historySelectLabel}>Réfrigérateur</label>
                  <select
                    className={styles.historySelect}
                    value={historyFridgeId}
                    onChange={(e) => setHistoryFridgeId(e.target.value)}
                  >
                    {fridges.map((f) => (
                      <option key={f.deviceId} value={f.deviceId}>{f.label} — {f.location}</option>
                    ))}
                  </select>
                </div>

                <div className={styles.periodTabs}>
                  {(['24h', '7d', '30d'] as HistoryPeriod[]).map((p) => (
                    <button
                      key={p}
                      className={`${styles.periodTab} ${historyPeriod === p ? styles.periodTabActive : ''}`}
                      onClick={() => setHistoryPeriod(p)}
                    >
                      {p === '24h' ? '24 heures' : p === '7d' ? '7 jours' : '30 jours'}
                    </button>
                  ))}
                </div>
              </div>

              {historyLoading && <div className={styles.historyLoading}>Chargement des données...</div>}

              {!historyLoading && historyReadings.length === 0 && (
                <div className={styles.empty}>Aucune donnée pour cette période.</div>
              )}

              {!historyLoading && historyReadings.length > 0 && (() => {
                const selectedFridge = fridges.find((f) => f.deviceId === historyFridgeId);
                const temps = historyReadings.map((r) => r.temperature);
                const hums = historyReadings.map((r) => r.humidity);
                const minTemp = Math.min(...temps).toFixed(1);
                const maxTemp = Math.max(...temps).toFixed(1);
                const avgTemp = (temps.reduce((a, b) => a + b, 0) / temps.length).toFixed(1);
                const avgHum = (hums.reduce((a, b) => a + b, 0) / hums.length).toFixed(1);
                return (
                  <>
                    <div className={styles.historyStats}>
                      <div className={styles.historyStat}>
                        <span className={styles.historyStatLabel}>Temp. min</span>
                        <span className={styles.historyStatValue}>{minTemp}°C</span>
                      </div>
                      <div className={styles.historyStat}>
                        <span className={styles.historyStatLabel}>Temp. max</span>
                        <span className={styles.historyStatValue}>{maxTemp}°C</span>
                      </div>
                      <div className={styles.historyStat}>
                        <span className={styles.historyStatLabel}>Temp. moyenne</span>
                        <span className={styles.historyStatValue}>{avgTemp}°C</span>
                      </div>
                      <div className={styles.historyStat}>
                        <span className={styles.historyStatLabel}>Humidité moy.</span>
                        <span className={styles.historyStatValue}>{avgHum}%</span>
                      </div>
                    </div>
                    <div className={styles.historyChart}>
                      <ReadingChart readings={historyReadings} fridge={selectedFridge} height={320} period={historyPeriod} />
                    </div>
                    <div className={styles.tableWrap}>
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Température</th>
                            <th>Humidité</th>
                            <th>Batterie</th>
                          </tr>
                        </thead>
                        <tbody>
                          {[...historyReadings].reverse().map((r) => (
                            <tr key={r.id}>
                              <td>{new Date(r.recordedAt).toLocaleString('fr-FR')}</td>
                              <td>{r.temperature.toFixed(1)} °C</td>
                              <td>{r.humidity.toFixed(0)} %</td>
                              <td>{r.battery} %</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                );
              })()}
            </section>
          )}

          {/* ── ALERTES ── */}
          {activeSection === 'alerts' && (
            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>Suivi des alertes</h2>
                  <p>Assignation et réalisations des contrôleurs</p>
                </div>
              </div>

              {/* Stats */}
              <div className={styles.alertStats}>
                <div className={`${styles.statCard} ${styles.statActive}`}>
                  <AlertTriangle size={20} />
                  <span className={styles.statNum}>{activeCount}</span>
                  <span>En attente</span>
                </div>
                <div className={`${styles.statCard} ${styles.statInProgress}`}>
                  <Clock size={20} />
                  <span className={styles.statNum}>{inProgressCount}</span>
                  <span>En cours</span>
                </div>
                <div className={`${styles.statCard} ${styles.statResolved}`}>
                  <CheckCircle size={20} />
                  <span className={styles.statNum}>{resolvedAlerts.length}</span>
                  <span>Résolues</span>
                </div>
                <div className={`${styles.statCard} ${styles.statAssigned}`}>
                  <Users size={20} />
                  <span className={styles.statNum}>{controleurs.length}</span>
                  <span>Contrôleurs</span>
                </div>
              </div>

              {/* Active alerts list */}
              <h3 className={styles.subTitle}>Alertes non résolues</h3>
              {alertsLoading && <div className={styles.empty}>Chargement...</div>}
              {!alertsLoading && activeAlerts.length === 0 && (
                <div className={styles.empty}>Aucune alerte active.</div>
              )}
              <div className={styles.alertRows}>
                {activeAlerts.map((alert) => (
                  <div key={alert.id} className={`${styles.alertRow} ${styles[`sev_${alert.severity.toLowerCase()}`]}`}>
                    <div className={styles.alertRowInfo}>
                      <strong>{alert.deviceId}</strong>
                      <span>{alert.message}</span>
                      <small>{new Date(alert.createdAt).toLocaleString('fr-FR')}</small>
                    </div>
                    <div className={styles.alertRowMeta}>
                      <span className={`${styles.alertStatusBadge} ${styles[`ast_${(alert.status ?? 'ACTIVE').toLowerCase()}`]}`}>
                        {STATUS_LABELS[alert.status ?? 'ACTIVE']}
                      </span>
                      {alert.assignedToName && (
                        <span className={styles.assignedName}>{alert.assignedToName}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Recent resolutions */}
              {resolvedAlerts.length > 0 && (
                <>
                  <h3 className={styles.subTitle}>Résolutions récentes</h3>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>Alerte</th>
                          <th>Résolu par</th>
                          <th>Date</th>
                          <th>Durée</th>
                          <th>Note d'intervention</th>
                        </tr>
                      </thead>
                      <tbody>
                        {resolvedAlerts.map((alert) => {
                          const duration = alert.assignedAt && alert.resolvedAt
                            ? new Date(alert.resolvedAt).getTime() - new Date(alert.assignedAt).getTime()
                            : null;
                          return (
                            <tr key={alert.id}>
                              <td>
                                <strong>{alert.deviceId}</strong>
                                <br />
                                <small>{alert.message}</small>
                              </td>
                              <td>{alert.resolvedByName ?? '—'}</td>
                              <td>{alert.resolvedAt ? new Date(alert.resolvedAt).toLocaleString('fr-FR') : '—'}</td>
                              <td>{duration != null ? formatDuration(duration) : '—'}</td>
                              <td className={styles.noteCell}>{alert.resolutionNote ?? '—'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {/* Per-contrôleur stats */}
              {controleurs.length > 0 && (
                <>
                  <h3 className={styles.subTitle}>Performance des contrôleurs</h3>
                  <div className={styles.techStatCards}>
                    {techStats.map(({ tech, count, avgMs }) => (
                      <div key={tech.id} className={styles.techStatCard}>
                        <div className={styles.techStatName}>{tech.name}</div>
                        <div className={styles.techStatDetail}>
                          <span className={styles.techStatCount}>{count}</span>
                          <span className={styles.techStatLabel}>résolution(s)</span>
                        </div>
                        {count > 0 && avgMs > 0 && (
                          <div className={styles.techStatAvg}>
                            Temps moyen : <strong>{formatDuration(avgMs)}</strong>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
