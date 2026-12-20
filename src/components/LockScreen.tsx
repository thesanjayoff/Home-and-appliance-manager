import React, { useState } from 'react';
import { useI18n } from '../i18n';
import { IconBrandMark, IconLock } from './Icons';

interface LockScreenProps {
  mode: 'app' | 'valuables';
  onUnlock: (pin: string) => Promise<boolean>;
  onCancel?: () => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({ mode, onUnlock, onCancel }) => {
  const { t } = useI18n();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) return;
    setBusy(true);
    setError('');
    try {
      const ok = await onUnlock(pin.trim());
      if (!ok) {
        setError(t('lock.wrongPin'));
        setPin('');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        minHeight: mode === 'app' ? '100dvh' : undefined,
        display: 'grid',
        placeItems: 'center',
        padding: 20,
        background: mode === 'app' ? 'var(--bg)' : 'transparent',
      }}
    >
      <form className="card stack" style={{ width: '100%', maxWidth: 380, padding: 26 }} onSubmit={handleSubmit}>
        <div className="row">
          <div className="brand-mark">{mode === 'app' ? <IconBrandMark size={20} /> : <IconLock size={20} />}</div>
          <h2>{mode === 'app' ? t('lock.title') : t('lock.valuablesTitle')}</h2>
        </div>
        <p className="small muted">{t('common.encryptedLocal')}</p>
        <div className="field">
          <label htmlFor={`pin-${mode}`}>PIN</label>
          <input
            id={`pin-${mode}`}
            className="input"
            type="password"
            inputMode="numeric"
            autoFocus
            autoComplete="off"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="••••"
          />
        </div>
        {error && <p className="small" style={{ color: 'var(--accent)', fontWeight: 600 }}>{error}</p>}
        <div className="row">
          <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={busy}>
            {busy ? '...' : t('lock.unlock')}
          </button>
          {onCancel && (
            <button type="button" className="btn btn-secondary" onClick={onCancel}>
              {t('common.cancel')}
            </button>
          )}
        </div>
      </form>
    </div>
  );
};
