import { useEffect, useState } from 'react';
import { Plus, Save, Settings, Thermometer, Users, X } from 'lucide-react';
import api from '../api/axios';
import Header from '../components/Header';
import { logout } from '../features/auth/authSlice';
import { useAppDispatch } from '../hooks/redux';
import type { Refrigerator, User } from '../types';
import styles from './AdminPanel.module.css';

type ActiveSection = 'technicians' | 'refrigerators';

interface TechForm {
  name: string;
  email: string;
  password: string;
  fridgeIds: string[];
}

const EMPTY_FORM: TechForm = { name: '', email: '', password: '', fridgeIds: [] };

export default function AdminPanel() {
  const dispatch = useAppDispatch();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeSection, setActiveSection] = useState<ActiveSection>('technicians');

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
  });

  const technicians = users.filter((u) => u.role === 'technician');

  useEffect(() => {
    Promise.all([
      api.get<User[]>('/users'),
      api.get<Refrigerator[]>('/fridges'),
    ]).then(([usersRes, fridgesRes]) => {
      setUsers(usersRes.data);
      setFridges(fridgesRes.data);
    }).catch(() => setError('Impossible de charger les données'));
  }, []);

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

  async function handleCreateTechnician() {
    if (!form.name || !form.email || !form.password) return;
    setSaving(true);
    setError(null);
    try {
      const { data } = await api.post<User>('/users', {
        name: form.name,
        email: form.email,
        password: form.password,
        role: 'technician',
        assignedFridgeIds: form.fridgeIds,
      });
      setUsers((prev) => [...prev, data]);
      setForm(EMPTY_FORM);
      setShowForm(false);
    } catch {
      setError('Erreur lors de la création du technicien');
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
      });
      setFridges((prev) => prev.map((f) => (f.deviceId === deviceId ? data : f)));
      setEditingFridgeId(null);
    } catch {
      setError('Erreur lors de la mise à jour du réfrigérateur');
    } finally {
      setSaving(false);
    }
  }

  function navTo(section: ActiveSection) {
    setActiveSection(section);
  }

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
              className={`${styles.navItem} ${activeSection === 'technicians' ? styles.navActive : ''}`}
              onClick={() => navTo('technicians')}
            >
              <Users size={18} />
              Techniciens
              <span className={styles.navBadge}>{technicians.length}</span>
            </button>
            <button
              className={`${styles.navItem} ${activeSection === 'refrigerators' ? styles.navActive : ''}`}
              onClick={() => navTo('refrigerators')}
            >
              <Thermometer size={18} />
              Réfrigérateurs
              <span className={styles.navBadge}>{fridges.length}</span>
            </button>
          </nav>
        </aside>

        <main className={styles.main}>
          {error && <div className={styles.error}>{error}</div>}

          {activeSection === 'technicians' && (
            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <div>
                  <h2>Techniciens</h2>
                  <p>{technicians.length} compte(s) technicien</p>
                </div>
                <button className={styles.addBtn} onClick={() => { setShowForm((v) => !v); setForm(EMPTY_FORM); }}>
                  <Plus size={18} />
                  Nouveau technicien
                </button>
              </div>

              {showForm && (
                <div className={styles.createCard}>
                  <div className={styles.createCardHeader}>
                    <h3>Créer un technicien</h3>
                    <button className={styles.closeBtn} onClick={() => setShowForm(false)}><X size={18} /></button>
                  </div>
                  <div className={styles.formGrid}>
                    <label className={styles.field}>
                      <span>Nom complet</span>
                      <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ex: Technicien Bloc B" />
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
                    <button className={styles.saveBtn} onClick={handleCreateTechnician} disabled={saving || !form.name || !form.email || !form.password}>
                      <Save size={16} />
                      {saving ? 'Création...' : 'Créer'}
                    </button>
                  </div>
                </div>
              )}

              <div className={styles.techList}>
                {technicians.length === 0 && !showForm && (
                  <div className={styles.empty}>Aucun technicien. Créez-en un avec le bouton ci-dessus.</div>
                )}
                {technicians.map((tech) => (
                  <div key={tech.id} className={styles.techCard}>
                    <div className={styles.techCardHeader}>
                      <div className={styles.techInfo}>
                        <strong>{tech.name}</strong>
                        <span className={styles.email}>{tech.email}</span>
                        <span className={styles.roleBadge}>Technicien</span>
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
        </main>
      </div>
    </div>
  );
}
