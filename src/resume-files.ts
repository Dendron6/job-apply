const DB_NAME = "job-apply";
const STORE = "resumes";

type ResumeRecord = { fileName: string; bytes: ArrayBuffer };

export type StoredResume = { id: string; fileName: string; bytes: Uint8Array };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function requestDone<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.addEventListener("complete", () => resolve());
    transaction.addEventListener("error", () => reject(transaction.error));
    transaction.addEventListener("abort", () => reject(transaction.error));
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => Promise<T> | T): Promise<T> {
  const db = await openDb();
  try {
    const transaction = db.transaction(STORE, mode);
    const done = transactionDone(transaction);
    const result = await run(transaction.objectStore(STORE));
    await done;
    return result;
  } finally {
    db.close();
  }
}

export async function putResume(id: string, fileName: string, bytes: Uint8Array): Promise<void> {
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  await withStore("readwrite", (store) => {
    store.put({ fileName, bytes: copy } satisfies ResumeRecord, id);
  });
}

export async function getResume(id: string): Promise<Blob | null> {
  return withStore("readonly", async (store) => {
    const record = await requestDone<ResumeRecord | undefined>(store.get(id));
    if (!record?.bytes) return null;
    return new Blob([record.bytes], { type: "application/pdf" });
  });
}

export async function deleteResume(id: string): Promise<void> {
  await withStore("readwrite", (store) => {
    store.delete(id);
  });
}

export async function clearResumes(): Promise<void> {
  await withStore("readwrite", (store) => {
    store.clear();
  });
}

export async function allResumes(): Promise<StoredResume[]> {
  return withStore("readonly", async (store) => {
    const keysRequest = store.getAllKeys();
    const valuesRequest = store.getAll();
    const keys = await requestDone<IDBValidKey[]>(keysRequest);
    const values = await requestDone<ResumeRecord[]>(valuesRequest);
    return keys.map((key, index) => ({
      id: String(key),
      fileName: values[index]?.fileName || "resume.pdf",
      bytes: new Uint8Array(values[index]?.bytes ?? new ArrayBuffer(0)),
    }));
  });
}

export function encodeBytes(bytes: Uint8Array): string {
  let binary = "";
  const size = 0x8000;
  for (let index = 0; index < bytes.length; index += size) {
    binary += String.fromCharCode(...bytes.subarray(index, index + size));
  }
  return btoa(binary);
}

export function decodeBytes(data: string): Uint8Array | null {
  try {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}
