import { DataRow, ProcessingStep } from '../types';

const DB_NAME = 'dataGenieDB';
const DB_VERSION = 1;
const SNAPSHOTS_STORE = 'snapshots';
const SESSION_STORE = 'session';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(SNAPSHOTS_STORE)) {
        db.createObjectStore(SNAPSHOTS_STORE);
      }
      if (!db.objectStoreNames.contains(SESSION_STORE)) {
        db.createObjectStore(SESSION_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const CHUNK_SIZE = 500;

export interface SnapshotMeta {
  totalRows: number;
  totalChunks: number;
  columns: string[];
}

export async function writeSnapshot(
  step: ProcessingStep,
  data: DataRow[],
  onProgress?: (progress: number) => void
): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(SNAPSHOTS_STORE, 'readwrite');
  const store = tx.objectStore(SNAPSHOTS_STORE);

  const totalChunks = Math.ceil(data.length / CHUNK_SIZE);
  for (let i = 0; i < data.length; i += CHUNK_SIZE) {
    const chunk = data.slice(i, i + CHUNK_SIZE);
    await new Promise<void>((resolve, reject) => {
      const req = store.put(chunk, `${step}_chunk_${Math.floor(i / CHUNK_SIZE)}`);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    if (onProgress) {
      onProgress(Math.round(((i + CHUNK_SIZE) / data.length) * 100));
    }
  }

  const meta: SnapshotMeta = {
    totalRows: data.length,
    totalChunks,
    columns: data.length > 0 ? Object.keys(data[0]) : [],
  };
  await new Promise<void>((resolve, reject) => {
    const req = store.put(meta, `${step}_meta`);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function readSnapshot(step: ProcessingStep): Promise<DataRow[]> {
  const db = await openDB();
  const tx = db.transaction(SNAPSHOTS_STORE, 'readonly');
  const store = tx.objectStore(SNAPSHOTS_STORE);

  const meta = await new Promise<SnapshotMeta | null>((resolve, reject) => {
    const req = store.get(`${step}_meta`);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });

  if (!meta) return [];

  const result: DataRow[] = new Array(meta.totalRows);
  let offset = 0;
  for (let i = 0; i < meta.totalChunks; i++) {
    const chunk = await new Promise<DataRow[]>((resolve, reject) => {
      const req = store.get(`${step}_chunk_${i}`);
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    for (let j = 0; j < chunk.length; j++) {
      result[offset + j] = chunk[j];
    }
    offset += chunk.length;
  }

  return result;
}

export async function hasSnapshot(step: ProcessingStep): Promise<boolean> {
  const db = await openDB();
  const tx = db.transaction(SNAPSHOTS_STORE, 'readonly');
  const store = tx.objectStore(SNAPSHOTS_STORE);
  return new Promise((resolve) => {
    const req = store.get(`${step}_meta`);
    req.onsuccess = () => resolve(!!req.result);
    req.onerror = () => resolve(false);
  });
}

export async function appendSnapshotChunk(step: ProcessingStep, chunk: DataRow[], chunkIndex: number): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(SNAPSHOTS_STORE, 'readwrite');
  const store = tx.objectStore(SNAPSHOTS_STORE);
  await new Promise<void>((resolve, reject) => {
    const req = store.put(chunk, `${step}_chunk_${chunkIndex}`);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function finalizeSnapshot(step: ProcessingStep, totalRows: number, columns: string[]): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(SNAPSHOTS_STORE, 'readwrite');
  const store = tx.objectStore(SNAPSHOTS_STORE);
  const totalChunks = Math.ceil(totalRows / CHUNK_SIZE);
  const meta: SnapshotMeta = { totalRows, totalChunks, columns };
  await new Promise<void>((resolve, reject) => {
    const req = store.put(meta, `${step}_meta`);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function deleteSnapshot(step: ProcessingStep): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(SNAPSHOTS_STORE, 'readwrite');
  const store = tx.objectStore(SNAPSHOTS_STORE);

  const meta = await new Promise<SnapshotMeta | null>((resolve, reject) => {
    const req = store.get(`${step}_meta`);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });

  if (meta) {
    for (let i = 0; i < meta.totalChunks; i++) {
      store.delete(`${step}_chunk_${i}`);
    }
    store.delete(`${step}_meta`);
  }
}

export interface SessionMetadata {
  fileName: string;
  currentStep: ProcessingStep;
  availableSteps: ProcessingStep[];
  analysisConfig: { targetCol: string; topFeatures: string[] };
  timestamp: number;
  rowCount: number;
  columns: string[];
}

export async function saveSession(meta: SessionMetadata): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(SESSION_STORE, 'readwrite');
  const store = tx.objectStore(SESSION_STORE);
  await new Promise<void>((resolve, reject) => {
    const req = store.put(meta, 'current');
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function loadSession(): Promise<SessionMetadata | null> {
  const db = await openDB();
  const tx = db.transaction(SESSION_STORE, 'readonly');
  const store = tx.objectStore(SESSION_STORE);
  return new Promise((resolve) => {
    const req = store.get('current');
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => resolve(null);
  });
}

export async function clearSession(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([SNAPSHOTS_STORE, SESSION_STORE], 'readwrite');
  tx.objectStore(SNAPSHOTS_STORE).clear();
  tx.objectStore(SESSION_STORE).clear();
}
