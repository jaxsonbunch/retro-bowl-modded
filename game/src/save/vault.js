import { VAULT } from "../config.js";

const STORE_NAME = "records";

/**
 * Durable storage for named save slots and backups. IndexedDB is used because
 * a career save is ~370 KB and localStorage (~5 MB, shared with the game)
 * would only hold a handful.
 *
 * Records: { id, kind: "slot" | "backup", name, createdAt, automatic, snapshot, summary }
 */
export function createIndexedDbVault(databaseName = VAULT.databaseName) {
  let connection = null;

  const open = () => {
    connection ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return connection;
  };

  async function run(mode, action) {
    const database = await open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, mode);
      const request = action(transaction.objectStore(STORE_NAME));
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  }

  return {
    getAll: () => run("readonly", (store) => store.getAll()),
    get: (id) => run("readonly", (store) => store.get(id)),
    put: (record) => run("readwrite", (store) => store.put(record)),
    delete: (id) => run("readwrite", (store) => store.delete(id)),
    clear: () => run("readwrite", (store) => store.clear()),
  };
}
