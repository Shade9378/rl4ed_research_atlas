export const name = "rl4ed:" + new URL("../", import.meta.url).pathname;
export function openStorage() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("atlas");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export function read(db, key) {
  return new Promise((resolve, reject) => {
    const request = db.transaction("atlas").objectStore("atlas").get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export function commit(db, bytes, previous) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("atlas", "readwrite");
    const store = tx.objectStore("atlas");
    const check = store.get("revision");
    const revision = crypto.randomUUID();
    check.onsuccess = () => {
      if (check.result !== previous) {
        tx.abort();
        return;
      }
      store.put(bytes, "database");
      store.put(revision, "revision");
    };
    tx.oncomplete = () => resolve(revision);
    tx.onabort = () =>
      reject(
        tx.error ||
          Error("The atlas changed in another tab. Reload before editing."),
      );
  });
}
