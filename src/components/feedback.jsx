// Toasts (with Undo) and an in-app confirm dialog that replaces window.confirm.
import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

let pushToast = () => {};
let openConfirm = () => Promise.resolve(false);

export function toast(message, opts = {}) { pushToast({ id: Math.random(), message, ...opts }); }
export function confirmDialog(opts) { return openConfirm(typeof opts === 'string' ? { message: opts } : opts); }

export function FeedbackHost() {
  const [toasts, setToasts] = useState([]);
  const [confirm, setConfirm] = useState(null);

  useEffect(() => {
    pushToast = (t) => {
      setToasts((list) => [...list.slice(-2), t]);
      setTimeout(() => setToasts((list) => list.filter((x) => x.id !== t.id)), t.duration || (t.undo ? 7000 : 3500));
    };
    openConfirm = (opts) => new Promise((resolve) => setConfirm({ ...opts, resolve }));
  }, []);

  const close = (val) => { confirm?.resolve(val); setConfirm(null); };
  useEffect(() => {
    if (!confirm) return;
    const onKey = (e) => { if (e.key === 'Escape') close(false); if (e.key === 'Enter') close(true); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <>
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone || ''}`}>
            <span>{t.message}</span>
            {t.undo && <button className="toast-undo" onClick={() => { t.undo(); setToasts((l) => l.filter((x) => x.id !== t.id)); }}>Undo</button>}
            <button className="icon-btn sm" aria-label="Dismiss" onClick={() => setToasts((l) => l.filter((x) => x.id !== t.id))}><X size={14} /></button>
          </div>
        ))}
      </div>
      {confirm && (
        <div className="modal-overlay" onClick={() => close(false)}>
          <div className="modal confirm" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>{confirm.title || 'Are you sure?'}</h3>
            {confirm.message && <p className="muted">{confirm.message}</p>}
            <div className="modal-actions">
              <button className="btn ghost" onClick={() => close(false)}>{confirm.cancelLabel || 'Cancel'}</button>
              <button className={`btn ${confirm.danger ? 'danger' : 'primary'}`} autoFocus onClick={() => close(true)}>{confirm.confirmLabel || 'Confirm'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
