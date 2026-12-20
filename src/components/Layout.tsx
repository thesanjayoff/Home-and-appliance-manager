import React from 'react';
import { useI18n } from '../i18n';
import {
  IconBox,
  IconBrandMark,
  IconHome,
  IconLock,
  IconSettings,
  IconShield,
  IconSun,
  IconWrench,
} from './Icons';

export type NavTab = 'home' | 'items' | 'care' | 'tools' | 'settings';

interface LayoutProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  hasLock: boolean;
  onLockNow: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  guestMode: boolean;
  onExitGuest: () => void;
  undoToast?: { message: string; onUndo: () => void; onDismiss: () => void } | null;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  activeTab,
  onSelectTab,
  hasLock,
  onLockNow,
  theme,
  onToggleTheme,
  guestMode,
  onExitGuest,
  undoToast,
  children,
}) => {
  const { t, lang, toggleLang, appName } = useI18n();

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: t('nav.home'), icon: <IconHome size={20} /> },
    { id: 'items', label: t('nav.items'), icon: <IconBox size={20} /> },
    { id: 'care', label: t('nav.care'), icon: <IconShield size={20} /> },
    { id: 'tools', label: t('nav.tools'), icon: <IconWrench size={20} /> },
    { id: 'settings', label: t('nav.settings'), icon: <IconSettings size={20} /> },
  ];

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-row">
          <div className="brand-mark">
            <IconBrandMark size={20} />
          </div>
          <span className="brand-title">{appName}</span>
        </div>

        <div className="topbar-actions">
          <button
            type="button"
            className="lang-pill"
            onClick={toggleLang}
            aria-label={lang === 'en' ? 'Switch to Tamil' : 'Switch to English'}
          >
            {lang === 'en' ? 'தமிழ்' : 'EN'}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            <IconSun size={18} />
          </button>
          {hasLock && (
            <button
              type="button"
              className="icon-btn"
              onClick={onLockNow}
              aria-label="Lock app"
              title="Lock app"
            >
              <IconLock size={18} />
            </button>
          )}
        </div>
      </header>

      <nav className="nav-rail" aria-label="Main navigation">
        {navItems.map((n) => (
          <button
            key={n.id}
            type="button"
            className="nav-rail-btn"
            aria-current={activeTab === n.id ? 'page' : undefined}
            onClick={() => onSelectTab(n.id)}
          >
            {n.icon}
            <span>{n.label}</span>
          </button>
        ))}
        <div style={{ flex: 1 }} />
        <div className="xs muted" style={{ padding: '10px 12px', lineHeight: 1.45 }}>
          {t('common.encryptedLocal')}
        </div>
      </nav>

      <main className="main-content">
        {guestMode && (
          <div className="guest-banner" style={{ borderRadius: 12, marginBottom: 14 }}>
            <span>{t('common.guestModeBanner')}</span>
            <button type="button" className="btn btn-sm btn-secondary" onClick={onExitGuest}>
              {t('common.exitGuest')}
            </button>
          </div>
        )}
        {children}
      </main>

      <nav className="nav-bottom" aria-label="Bottom navigation">
        {navItems.map((n) => (
          <button
            key={n.id}
            type="button"
            className="nav-bottom-btn"
            aria-current={activeTab === n.id ? 'page' : undefined}
            onClick={() => onSelectTab(n.id)}
          >
            {n.icon}
            <span>{n.label}</span>
          </button>
        ))}
      </nav>

      {undoToast && (
        <div className="undo-toast" role="status" aria-live="polite">
          <span className="small">{undoToast.message}</span>
          <div className="row">
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={undoToast.onUndo}
            >
              {t('common.undo')}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              style={{ color: 'inherit' }}
              onClick={undoToast.onDismiss}
              aria-label={t('common.close')}
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
