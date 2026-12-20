import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { STORAGE_KEYS } from './config';
import { db, DEFAULT_EMERGENCY_CARD } from './db/db';
import {
  hasAppLock,
  initCrypto,
  isValuablesUnlocked,
  lockApp,
  unlockAppWithPin,
  unlockValuablesWithPin,
} from './db/crypto';
import { seedDemoHousehold } from './db/demo';
import { createLocalAutoBackup, decryptDocumentMeta, decryptItem, restoreRecord, softDelete } from './db/repo';
import { I18nProvider, useI18n } from './i18n';
import { Layout, type NavTab } from './components/Layout';
import { LockScreen } from './components/LockScreen';
import { ItemFormModal } from './components/ItemFormModal';
import { HomePage } from './pages/HomePage';
import { ItemsPage } from './pages/ItemsPage';
import { ItemDetailPage } from './pages/ItemDetailPage';
import { CarePage } from './pages/CarePage';
import { ToolsPage } from './pages/ToolsPage';
import { SettingsPage } from './pages/SettingsPage';
import type { EmergencyCardData, Item } from './types';

function readInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return 'light';
}

const AppInner: React.FC = () => {
  const { t } = useI18n();
  const [cryptoState, setCryptoState] = useState<'booting' | 'locked' | 'ready'>('booting');
  const [theme, setTheme] = useState<'light' | 'dark'>(readInitialTheme);
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [careSubTab, setCareSubTab] = useState<string | undefined>();
  const [toolsSubTab, setToolsSubTab] = useState<string | undefined>();
  const [toolsItemId, setToolsItemId] = useState<string | undefined>();
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [itemFormState, setItemFormState] = useState<{ open: boolean; existing?: Item; bulk?: boolean; defaultLocId?: string }>({ open: false });
  const [showValuablesPrompt, setShowValuablesPrompt] = useState(false);
  const [valuablesOpen, setValuablesOpen] = useState(isValuablesUnlocked());
  const [lockFlag, setLockFlag] = useState(hasAppLock());
  const [guestMode, setGuestMode] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.guestMode) === '1';
    } catch {
      return false;
    }
  });
  const [activeMemberId, setActiveMemberId] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.activeMember) || 'member_owner';
    } catch {
      return 'member_owner';
    }
  });
  const [undoToast, setUndoToast] = useState<{ message: string; onUndo: () => void; onDismiss: () => void } | null>(null);
  const [decryptedItems, setDecryptedItems] = useState<Item[]>([]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(STORAGE_KEYS.theme, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    let active = true;
    (async () => {
      const state = await initCrypto();
      if (!active) return;
      if (state === 'locked') {
        setCryptoState('locked');
        return;
      }
      await seedDemoHousehold(false);
      // Create an automatic local backup if none exists yet.
      if ((await db.backups.count()) === 0) {
        await createLocalAutoBackup('Initial auto-snapshot');
      }
      if (active) {
        setLockFlag(hasAppLock());
        setValuablesOpen(isValuablesUnlocked());
        setCryptoState('ready');
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const rawItems = useLiveQuery(() => (cryptoState === 'ready' ? db.items.toArray() : []), [cryptoState]) ?? [];
  const rawDocs = useLiveQuery(() => (cryptoState === 'ready' ? db.documents.toArray() : []), [cryptoState]) ?? [];
  const locations = useLiveQuery(() => (cryptoState === 'ready' ? db.locations.toArray() : []), [cryptoState]) ?? [];
  const warranties = useLiveQuery(() => (cryptoState === 'ready' ? db.warranties.toArray() : []), [cryptoState]) ?? [];
  const amcs = useLiveQuery(() => (cryptoState === 'ready' ? db.amcs.toArray() : []), [cryptoState]) ?? [];
  const serviceLogs = useLiveQuery(() => (cryptoState === 'ready' ? db.serviceLogs.toArray() : []), [cryptoState]) ?? [];
  const reminders = useLiveQuery(() => (cryptoState === 'ready' ? db.reminders.toArray() : []), [cryptoState]) ?? [];
  const renewals = useLiveQuery(() => (cryptoState === 'ready' ? db.renewals.toArray() : []), [cryptoState]) ?? [];
  const gasLogs = useLiveQuery(() => (cryptoState === 'ready' ? db.gasLogs.toArray() : []), [cryptoState]) ?? [];
  const checklists = useLiveQuery(() => (cryptoState === 'ready' ? db.checklists.toArray() : []), [cryptoState]) ?? [];
  const brands = useLiveQuery(() => (cryptoState === 'ready' ? db.brands.toArray() : []), [cryptoState]) ?? [];
  const members = useLiveQuery(() => (cryptoState === 'ready' ? db.members.toArray() : []), [cryptoState]) ?? [];
  const auditLogs = useLiveQuery(() => (cryptoState === 'ready' ? db.auditLogs.toArray() : []), [cryptoState]) ?? [];
  const handovers = useLiveQuery(() => (cryptoState === 'ready' ? db.handovers.toArray() : []), [cryptoState]) ?? [];
  const movingBoxes = useLiveQuery(() => (cryptoState === 'ready' ? db.movingBoxes.toArray() : []), [cryptoState]) ?? [];
  const sharedLinks = useLiveQuery(() => (cryptoState === 'ready' ? db.sharedLinks.toArray() : []), [cryptoState]) ?? [];
  const backupsRaw = useLiveQuery(() => (cryptoState === 'ready' ? db.backups.toArray() : []), [cryptoState]) ?? [];
  const emergencySetting = useLiveQuery(() => (cryptoState === 'ready' ? db.settings.get('emergencyCard') : undefined), [cryptoState]);
  const [documents, setDocuments] = useState(rawDocs);

  useEffect(() => {
    if (cryptoState !== 'ready') return;
    let alive = true;
    Promise.all(rawItems.map(decryptItem)).then((list) => {
      if (alive) setDecryptedItems(list);
    });
    return () => {
      alive = false;
    };
  }, [rawItems, cryptoState]);

  useEffect(() => {
    if (cryptoState !== 'ready') return;
    let alive = true;
    Promise.all(rawDocs.map(decryptDocumentMeta)).then((list) => {
      if (alive) setDocuments(list);
    });
    return () => {
      alive = false;
    };
  }, [rawDocs, cryptoState]);

  if (cryptoState === 'booting') {
    return (
      <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 24 }}>
        <p className="small muted">{t('common.loading')}</p>
      </div>
    );
  }

  if (cryptoState === 'locked') {
    return (
      <LockScreen
        mode="app"
        onUnlock={async (pin) => {
          const ok = await unlockAppWithPin(pin);
          if (ok) {
            await seedDemoHousehold(false);
            setLockFlag(hasAppLock());
            setValuablesOpen(isValuablesUnlocked());
            setCryptoState('ready');
          }
          return ok;
        }}
      />
    );
  }

  const activeMember = members.find((m) => m.id === activeMemberId) || members[0];
  const emergencyCard = (emergencySetting?.value as EmergencyCardData) || DEFAULT_EMERGENCY_CARD;
  const selectedItem = selectedItemId ? decryptedItems.find((i) => i.id === selectedItemId && !i.deletedAt) : null;

  const handleSoftDeleteItem = async (item: Item) => {
    await softDelete('items', item.id, item.name);
    setSelectedItemId(null);
    setUndoToast({
      message: `${item.name} — ${t('undo.deleted')}`,
      onUndo: async () => {
        await restoreRecord('items', item.id, item.name);
        setUndoToast(null);
      },
      onDismiss: () => setUndoToast(null),
    });
  };

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    setSelectedItemId(null);
  };

  const handleToggleGuest = (next: boolean) => {
    setGuestMode(next);
    try {
      localStorage.setItem(STORAGE_KEYS.guestMode, next ? '1' : '0');
    } catch {
      // ignore
    }
  };

  const handleSelectMember = (id: string) => {
    setActiveMemberId(id);
    try {
      localStorage.setItem(STORAGE_KEYS.activeMember, id);
    } catch {
      // ignore
    }
  };

  return (
    <Layout
      activeTab={activeTab}
      onSelectTab={handleSelectTab}
      hasLock={lockFlag}
      onLockNow={() => {
        lockApp();
        setCryptoState('locked');
      }}
      theme={theme}
      onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
      guestMode={guestMode}
      onExitGuest={() => handleToggleGuest(false)}
      undoToast={undoToast}
    >
      {selectedItem ? (
        <ItemDetailPage
          item={selectedItem}
          locations={locations}
          documents={documents}
          warranties={warranties}
          serviceLogs={serviceLogs}
          brands={brands}
          ownerName={activeMember?.name || 'Owner'}
          onBack={() => setSelectedItemId(null)}
          onEdit={() => setItemFormState({ open: true, existing: selectedItem })}
          onDelete={() => handleSoftDeleteItem(selectedItem)}
          onOpenRepairHelper={(id) => {
            setSelectedItemId(null);
            setToolsItemId(id);
            setToolsSubTab('decisions');
            setActiveTab('tools');
          }}
        />
      ) : activeTab === 'home' ? (
        <HomePage
          items={decryptedItems}
          locations={locations}
          warranties={warranties}
          amcs={amcs}
          serviceLogs={serviceLogs}
          reminders={reminders}
          guestMode={guestMode}
          onAddItem={() => setItemFormState({ open: true })}
          onOpenScanner={() => {
            setToolsSubTab('qr');
            setActiveTab('tools');
          }}
          onOpenClaimKit={(id) => {
            if (id) {
              setSelectedItemId(id);
              setActiveTab('items');
            }
          }}
          onOpenEmergency={() => setActiveTab('settings')}
          onOpenItem={(id) => setSelectedItemId(id)}
          onGoToCare={(sub) => {
            setCareSubTab(sub);
            setActiveTab('care');
          }}
        />
      ) : activeTab === 'items' ? (
        <ItemsPage
          items={decryptedItems}
          locations={locations}
          documents={documents}
          warranties={warranties}
          activeMember={activeMember}
          valuablesUnlocked={valuablesOpen}
          onRequestUnlockValuables={() => setShowValuablesPrompt(true)}
          onAddItem={(bulk, defaultLocId) => setItemFormState({ open: true, bulk, defaultLocId })}
          onOpenItem={(id) => setSelectedItemId(id)}
        />
      ) : activeTab === 'care' ? (
        <CarePage
          initialTab={careSubTab}
          items={decryptedItems}
          warranties={warranties}
          amcs={amcs}
          serviceLogs={serviceLogs}
          reminders={reminders}
          renewals={renewals}
          gasLogs={gasLogs}
          checklists={checklists}
          members={members}
          onOpenItem={(id) => setSelectedItemId(id)}
        />
      ) : activeTab === 'tools' ? (
        <ToolsPage
          initialTab={toolsSubTab}
          initialItemId={toolsItemId}
          items={decryptedItems}
          locations={locations}
          documents={documents}
          warranties={warranties}
          amcs={amcs}
          serviceLogs={serviceLogs}
          brands={brands}
          handovers={handovers}
          movingBoxes={movingBoxes}
          onOpenItem={(id) => setSelectedItemId(id)}
        />
      ) : (
        <SettingsPage
          items={decryptedItems}
          members={members}
          auditLogs={auditLogs}
          sharedLinks={sharedLinks}
          backups={backupsRaw.map((b) => b.meta)}
          emergencyCard={emergencyCard}
          theme={theme}
          onSetTheme={setTheme}
          guestMode={guestMode}
          onToggleGuestMode={handleToggleGuest}
          activeMemberId={activeMemberId}
          onSelectActiveMember={handleSelectMember}
          onRefreshLocks={() => {
            setLockFlag(hasAppLock());
            setValuablesOpen(isValuablesUnlocked());
          }}
        />
      )}

      {itemFormState.open && (
        <ItemFormModal
          existing={itemFormState.existing}
          bulkMode={itemFormState.bulk}
          defaultLocationId={itemFormState.defaultLocId}
          locations={locations}
          members={members}
          onSaved={() => {}}
          onClose={() => setItemFormState({ open: false })}
        />
      )}

      {showValuablesPrompt && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <LockScreen
            mode="valuables"
            onUnlock={async (pin) => {
              const ok = await unlockValuablesWithPin(pin);
              if (ok) {
                setValuablesOpen(true);
                setShowValuablesPrompt(false);
              }
              return ok;
            }}
            onCancel={() => setShowValuablesPrompt(false)}
          />
        </div>
      )}
    </Layout>
  );
};

export const App: React.FC = () => (
  <I18nProvider>
    <AppInner />
  </I18nProvider>
);

export default App;
