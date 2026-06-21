import { LogOut, Menu, Settings } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import styles from './Header.module.css';

interface HeaderProps {
  userRole?: string;
  mode?: 'dashboard' | 'admin';
  onMenuClick: () => void;
  onLogout: () => void;
}

export default function Header({ userRole, mode = 'dashboard', onMenuClick, onLogout }: HeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.left}>
        <button className={styles.iconButton} onClick={onMenuClick} title="Basculer le menu" aria-label="Basculer le menu">
          <Menu size={22} />
        </button>
        <div>
          <h1>ColdGuard</h1>
          <p>Réfrigérateurs hospitaliers</p>
        </div>
      </div>

      <div className={styles.right}>
        {mode === 'admin' && (
          <NavLink to="/" className={styles.adminLink}>
            Dashboard
          </NavLink>
        )}
        {mode === 'dashboard' && userRole === 'admin' && (
          <NavLink to="/admin" className={({ isActive }) => `${styles.adminLink} ${isActive ? styles.adminLinkActive : ''}`}>
            <Settings size={17} />
            Admin
          </NavLink>
        )}
        <button className={styles.logout} onClick={onLogout}>
          <LogOut size={17} />
          Déconnexion
        </button>
      </div>
    </header>
  );
}
