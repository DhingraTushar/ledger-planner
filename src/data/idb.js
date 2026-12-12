// Minimal promise wrapper over IndexedDB: one database per account (or 'local').
export function openDb(name) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('records')) db.createObjectStore('records', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
const done = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });

export async function readAll(db) {
  return new Promise((resolve, reject) => {
    const req = db.transaction('records').objectStore('records').getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}
export async function writeRecords(db, records, removeKeys = []) {
  const tx = db.transaction('records', 'readwrite');
  const st = tx.objectStore('records');
  records.forEach((r) => st.put(r));
  removeKeys.forEach((k) => st.delete(k));
  return done(tx);
}
export async function getMeta(db, key) {
  return new Promise((resolve, reject) => {
    const req = db.transaction('meta').objectStore('meta').get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}
export async function setMeta(db, key, value) {
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put(value, key);
  return done(tx);
}
export async function clearDb(db) {
  const tx = db.transaction(['records', 'meta'], 'readwrite');
  tx.objectStore('records').clear(); tx.objectStore('meta').clear();
  return done(tx);
}
