import { createClient } from '@supabase/supabase-js';

// Cloud connection details come from the build (.env → VITE_SUPABASE_*), or can be
// pasted in-app (stored on this device) so a build without them still works.
const LS_KEY = 'ledger-cloud-config';

// Read before the client starts (it consumes the URL): did we arrive from a password-reset email?
export const arrivedFromRecovery = typeof location !== 'undefined' && /type=recovery/.test(location.hash + location.search);

export function getCloudConfig() {
  const envUrl = import.meta.env.VITE_SUPABASE_URL, envKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (envUrl && envKey) return { url: envUrl, key: envKey, source: 'build' };
  try { const c = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); if (c?.url && c?.key) return { ...c, source: 'device' }; } catch { /* ignore */ }
  return null;
}
export function saveCloudConfig(url, key) { localStorage.setItem(LS_KEY, JSON.stringify({ url: url.trim(), key: key.trim() })); }
export function clearCloudConfig() { localStorage.removeItem(LS_KEY); }

let client = null;
export function getSupabase() {
  if (client) return client;
  const cfg = getCloudConfig();
  if (!cfg) return null;
  client = createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  return client;
}
