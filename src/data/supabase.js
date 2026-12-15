import { createClient } from '@supabase/supabase-js';

// Cloud connection details come from the build (.env → VITE_SUPABASE_*), or can be
// pasted in-app (stored on this device) so a build without them still works.
const LS_KEY = 'ledger-cloud-config';

// Read before the client starts (it consumes the URL): did we arrive from a password-reset email?
export const arrivedFromRecovery = typeof location !== 'undefined' && /type=recovery/.test(location.hash + location.search);

// A database chosen on this device ("Use my own database") wins over the one built into the site.
export const hasBuiltInCloud = () => !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);
export function getCloudConfig() {
  try { const c = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); if (c?.url && c?.key) return { ...c, source: 'device' }; } catch { /* ignore */ }
  const envUrl = import.meta.env.VITE_SUPABASE_URL, envKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (envUrl && envKey) return { url: envUrl, key: envKey, source: 'build' };
  return null;
}
export const cloudHost = (cfg = getCloudConfig()) => { try { return new URL(cfg.url).host; } catch { return cfg?.url || ''; } };

// Checks a pasted project before switching to it. Returns { ok, text }.
export async function checkCloudConfig(url, key) {
  url = url.trim().replace(/\/+$/, ''); key = key.trim();
  if (!/^https:\/\/[^\s/]+$/.test(url)) return { ok: false, text: 'The Project URL should look like https://abcdefgh.supabase.co' };
  if (key.length < 20) return { ok: false, text: 'That key looks too short. Copy the publishable (or anon) key.' };
  if (/^sb_secret_/.test(key)) return { ok: false, text: 'That is the secret key. Never paste it into a website: copy the publishable key instead.' };
  let res, body = {};
  try {
    res = await fetch(`${url}/rest/v1/records?select=id&limit=1`, { headers: { apikey: key } });
    body = await res.json().catch(() => ({}));
  } catch { return { ok: false, text: "Couldn't reach that address. Check the Project URL." }; }
  const code = body.code || '', message = (body.message || '').toLowerCase();
  if (res.ok || code === '42501') return { ok: true }; // table exists (anon is rightly refused)
  if (code === 'PGRST205' || code === '42P01' || res.status === 404) return { ok: false, text: 'Connected, but the Ledger table is missing. Run the setup SQL (step 2) and try again.' };
  if (res.status === 401 && /api key|apikey|jwt|unregistered/.test(message)) return { ok: false, text: "The key doesn't match this project. Copy the publishable key from the same project." };
  return { ok: false, text: `Unexpected reply from the project (${res.status}${body.message ? `: ${body.message}` : ''}).` };
}
export function saveCloudConfig(url, key) { localStorage.setItem(LS_KEY, JSON.stringify({ url: url.trim().replace(/\/+$/, ''), key: key.trim() })); }
export function clearCloudConfig() { localStorage.removeItem(LS_KEY); }

let client = null;
export function getSupabase() {
  if (client) return client;
  const cfg = getCloudConfig();
  if (!cfg) return null;
  client = createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  return client;
}
