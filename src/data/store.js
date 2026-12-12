// Local-first record store with per-record cloud sync.
//
// Every piece of data is a record { kind, id, data, updated_at, deleted_at }.
// - Reads are synchronous from memory (loaded from IndexedDB at start), so the app
//   works fully offline.
// - Writes update memory + IndexedDB immediately and join an "outbox"; the outbox
//   is pushed to Supabase whenever we're online (debounced), and survives reloads.
// - Remote changes arrive by realtime subscription and by an incremental pull on
//   connect/focus. Conflicts resolve per record (not per file): a record with a
//   pending local edit keeps the local version until it has been pushed.
// - Deleting sets deleted_at (soft delete → Trash, restorable for 30 days).
import { openDb, readAll, writeRecords, getMeta, setMeta } from './idb.js';

const TRASH_DAYS = 30;
const keyOf = (kind, id) => `${kind}:${id}`;

class Store {
  constructor() {
    this.records = new Map();
    this.outbox = new Map(); // key -> { op: 'upsert'|'delete', v: number }
    this.versions = {}; // kind -> counter, for memoised selectors
    this.listeners = new Set();
    this.db = null;
    this.ns = null;
    this.ready = false;
    this.sb = null; this.userId = null; this.channel = null;
    this.status = { mode: 'local', state: 'idle', pending: 0, lastSync: null, error: null };
    this.flushTimer = null; this.flushing = false; this.seq = 0;
    this._onOnline = () => { this.setStatus({}); this.sync(); };
    this._onOffline = () => this.setStatus({});
    this._onFocus = () => { if (document.visibilityState === 'visible') this.pull(); };
  }

  // ---------- lifecycle ----------
  async open(ns) {
    this.close();
    this.ns = ns;
    this.db = await openDb(`ledger-v2-${ns}`);
    const rows = await readAll(this.db);
    this.records = new Map(rows.map((r) => [r.key, r]));
    this.outbox = new Map(Object.entries((await getMeta(this.db, 'outbox')) || {}));
    this.versions = {};
    this.initialSynced = !!(await getMeta(this.db, 'cursor')) || !!(await getMeta(this.db, 'pulledOnce'));
    this.ready = true;
    this.purgeOldTrash();
    this.emit(null);
  }

  close() {
    this.disconnect();
    this.ready = false;
    if (this.db) { this.db.close(); this.db = null; }
    this.records = new Map(); this.outbox = new Map();
  }

  async connect(sb, userId) {
    this.sb = sb; this.userId = userId;
    this.setStatus({ mode: 'cloud', state: 'syncing', error: null });
    window.addEventListener('online', this._onOnline);
    window.addEventListener('offline', this._onOffline);
    document.addEventListener('visibilitychange', this._onFocus);
    this.channel = sb.channel(`records-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: `user_id=eq.${userId}` }, (p) => { if (p.new && p.new.kind) this.applyRemote([p.new]); })
      .subscribe((s) => { if (s === 'SUBSCRIBED') this.pull(); });
    await this.sync();
  }

  disconnect() {
    window.removeEventListener('online', this._onOnline);
    window.removeEventListener('offline', this._onOffline);
    document.removeEventListener('visibilitychange', this._onFocus);
    if (this.channel && this.sb) this.sb.removeChannel(this.channel);
    this.channel = null; this.sb = null; this.userId = null;
    this.setStatus({ mode: 'local', state: 'idle', error: null });
  }

  // ---------- subscription ----------
  subscribe = (fn) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  emit(kinds) {
    if (kinds === null) this.seq++;
    (kinds || []).forEach((k) => { this.versions[k] = (this.versions[k] || 0) + 1; });
    if (kinds === null) Object.keys(this.versions).forEach((k) => { this.versions[k]++; });
    this.listeners.forEach((fn) => fn());
  }
  version(kind) { return `${this.seq}.${this.versions[kind] || 0}`; }
  setStatus(patch) {
    const online = typeof navigator === 'undefined' ? true : navigator.onLine;
    this.status = { ...this.status, ...patch, pending: this.outbox.size, online, initialSynced: this.initialSynced };
    this.listeners.forEach((fn) => fn());
  }

  // ---------- reads ----------
  all(kind) {
    const out = [];
    for (const r of this.records.values()) if (r.kind === kind && !r.deleted_at) out.push(r.data);
    return out;
  }
  get(kind, id) { const r = this.records.get(keyOf(kind, id)); return r && !r.deleted_at ? r.data : null; }
  trash() {
    const out = [];
    for (const r of this.records.values()) if (r.deleted_at) out.push(r);
    return out.sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));
  }
  dump() { return [...this.records.values()].filter((r) => !r.deleted_at).map(({ kind, id, data }) => ({ kind, id, data })); }

  // ---------- writes ----------
  put(kind, data) { return this.putMany([[kind, data]]); }
  putMany(pairs) {
    const now = new Date().toISOString();
    const changed = [], kinds = new Set();
    pairs.forEach(([kind, data]) => {
      if (!data || data.id == null) throw new Error(`record of kind ${kind} has no id`);
      const key = keyOf(kind, String(data.id));
      const rec = { key, kind, id: String(data.id), data, updated_at: now, deleted_at: null };
      this.records.set(key, rec); changed.push(rec); kinds.add(kind);
      this.queue(key, 'upsert');
    });
    this.persist(changed);
    this.emit([...kinds]);
  }
  update(kind, id, fn) { const cur = this.get(kind, id); if (cur) this.put(kind, fn(cur)); }
  remove(kind, id) { this.setDeleted([[kind, id]], new Date().toISOString()); }
  removeMany(pairs) { this.setDeleted(pairs, new Date().toISOString()); }
  restore(kind, id) { this.setDeleted([[kind, id]], null); }
  restoreMany(pairs) { this.setDeleted(pairs, null); }
  setDeleted(pairs, when) {
    const changed = [], kinds = new Set();
    pairs.forEach(([kind, id]) => {
      const key = keyOf(kind, String(id));
      const r = this.records.get(key); if (!r) return;
      const rec = { ...r, deleted_at: when, updated_at: new Date().toISOString() };
      this.records.set(key, rec); changed.push(rec); kinds.add(kind);
      this.queue(key, 'upsert');
    });
    this.persist(changed);
    this.emit([...kinds]);
  }
  purge(keys) {
    const kinds = new Set();
    keys.forEach((key) => { const r = this.records.get(key); if (r) kinds.add(r.kind); this.records.delete(key); this.queue(key, 'delete'); });
    this.persist([], keys);
    this.emit([...kinds]);
  }
  purgeOldTrash() {
    const cutoff = new Date(Date.now() - TRASH_DAYS * 86400000).toISOString();
    const old = this.trash().filter((r) => r.deleted_at < cutoff).map((r) => r.key);
    if (old.length) this.purge(old);
  }

  queue(key, op) {
    const prev = this.outbox.get(key);
    this.outbox.set(key, { op, v: (prev?.v || 0) + 1 });
    this.scheduleFlush();
  }
  async persist(records, removeKeys = []) {
    if (!this.db) return;
    try {
      await writeRecords(this.db, records, removeKeys);
      await setMeta(this.db, 'outbox', Object.fromEntries(this.outbox));
    } catch (e) { console.error('Local save failed', e); }
    this.setStatus({});
  }

  // ---------- sync ----------
  scheduleFlush() {
    if (!this.sb) return;
    clearTimeout(this.flushTimer);
    this.flushTimer = setTimeout(() => this.flush(), 500);
  }

  async sync() { await this.flush(); await this.pull(); }

  async flush() {
    if (!this.sb || this.flushing || this.outbox.size === 0 || !navigator.onLine) { this.setStatus({}); return; }
    this.flushing = true;
    this.setStatus({ state: 'syncing' });
    try {
      const batch = [...this.outbox.entries()].slice(0, 500);
      const upserts = [], deletes = [];
      batch.forEach(([key, e]) => {
        if (e.op === 'delete') { const i = key.indexOf(':'); deletes.push({ kind: key.slice(0, i), id: key.slice(i + 1) }); return; }
        const r = this.records.get(key); if (!r) return;
        upserts.push({ user_id: this.userId, kind: r.kind, id: r.id, data: r.data, deleted_at: r.deleted_at });
      });
      const serverTimes = {};
      if (upserts.length) {
        const { data, error } = await this.sb.from('records').upsert(upserts, { onConflict: 'user_id,kind,id' }).select('kind,id,updated_at');
        if (error) throw error;
        (data || []).forEach((row) => { serverTimes[keyOf(row.kind, row.id)] = row.updated_at; });
      }
      for (const d of deletes) {
        const { error } = await this.sb.from('records').delete().match({ user_id: this.userId, kind: d.kind, id: d.id });
        if (error) throw error;
      }
      const touched = [];
      batch.forEach(([key, e]) => {
        if (this.outbox.get(key)?.v === e.v) this.outbox.delete(key); // unchanged since we sent it
        const r = this.records.get(key);
        if (r && serverTimes[key]) { r.updated_at = serverTimes[key]; touched.push(r); }
      });
      await this.persist(touched);
      this.flushing = false;
      this.setStatus({ state: 'synced', lastSync: Date.now(), error: null });
      if (this.outbox.size) this.scheduleFlush();
    } catch (e) {
      this.flushing = false;
      console.warn('Sync push failed', e);
      this.setStatus({ state: 'error', error: e.message || String(e) });
      clearTimeout(this.flushTimer);
      this.flushTimer = setTimeout(() => this.flush(), 15000);
    }
  }

  async pull() {
    if (!this.sb || !navigator.onLine || !this.db) return;
    try {
      const cursor = await getMeta(this.db, 'cursor');
      // Small overlap guards against clock/commit ordering; applying a row twice is harmless.
      const since = cursor ? new Date(new Date(cursor).getTime() - 120000).toISOString() : '1970-01-01T00:00:00Z';
      let from = 0, max = cursor; const page = 1000;
      for (;;) {
        const { data, error } = await this.sb.from('records').select('kind,id,data,updated_at,deleted_at').gt('updated_at', since).order('updated_at').range(from, from + page - 1);
        if (error) throw error;
        if (data.length) { this.applyRemote(data); max = data[data.length - 1].updated_at; }
        if (data.length < page) break;
        from += page;
      }
      if (max) await setMeta(this.db, 'cursor', max);
      if (!this.initialSynced) { this.initialSynced = true; await setMeta(this.db, 'pulledOnce', true); }
      this.setStatus({ state: this.outbox.size ? 'syncing' : 'synced', lastSync: Date.now(), error: null });
    } catch (e) {
      console.warn('Sync pull failed', e);
      this.setStatus({ state: 'error', error: e.message || String(e) });
    }
  }

  applyRemote(rows) {
    const changed = [], kinds = new Set();
    rows.forEach((row) => {
      const key = keyOf(row.kind, row.id);
      if (this.outbox.has(key)) return; // local edit pending: it wins and will be pushed
      const cur = this.records.get(key);
      if (cur && cur.updated_at >= row.updated_at) return; // stale or already applied
      const rec = { key, kind: row.kind, id: row.id, data: row.data, updated_at: row.updated_at, deleted_at: row.deleted_at };
      this.records.set(key, rec); changed.push(rec); kinds.add(row.kind);
    });
    if (changed.length) { this.persist(changed); this.emit([...kinds]); }
  }

  // Bulk import (backup restore / legacy migration / copying device data into an account).
  importRecords(list) {
    this.putMany(list.map((r) => [r.kind, r.data]));
  }
}

export const store = new Store();
if (typeof window !== 'undefined') window.__ledgerStore = store; // handy for debugging from the console
