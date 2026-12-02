const DB_NAME = 'rds_audio_vault_v1';
const STORE_NAME = 'audio_blobs';
export const MAX_FIRESTORE_AUDIO_BYTES = 65 * 1024 * 1024; // 65 MB raw .mp3 / .m4a
export const MAX_FIRESTORE_CHUNKS = 150;
// Multiple of 4 so each chunk can be decoded cleanly without padding misalignment
const CHUNK_CHAR_SIZE = 700_000;

// IndexedDB requests can silently never settle (blocked upgrade, aborted
// transaction, quota, private mode). The local copy is only a cache, so every
// operation is capped and failures are swallowed instead of hanging uploads/deletes.
const IDB_TIMEOUT_MS = 5000;

function withIdbTimeout<T>(work: Promise<T>, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), IDB_TIMEOUT_MS);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      }
    );
  });
}

function openAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
}

export async function saveAudioBlobLocally(trackId: string, blob: Blob): Promise<void> {
  await withIdbTimeout(
    (async () => {
      const db = await openAudioDb();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(blob, trackId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
        });
      } finally {
        db.close();
      }
    })(),
    undefined
  );
}

export async function getLocalAudioBlob(trackId: string): Promise<Blob | null> {
  return withIdbTimeout<Blob | null>(
    (async () => {
      const db = await openAudioDb();
      try {
        return await new Promise<Blob | null>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const req = tx.objectStore(STORE_NAME).get(trackId);
          req.onsuccess = () => resolve((req.result as Blob) ?? null);
          req.onerror = () => reject(req.error);
          tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
        });
      } finally {
        db.close();
      }
    })(),
    null
  );
}

export async function deleteLocalAudioBlob(trackId: string): Promise<void> {
  await withIdbTimeout(
    (async () => {
      const db = await openAudioDb();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).delete(trackId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
        });
      } finally {
        db.close();
      }
    })(),
    undefined
  );
}

export function fileToBase64Chunks(file: File): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read audio file bytes.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Invalid audio encoding output.'));
        return;
      }
      const fullBase64 = result.slice(commaIdx + 1);
      if (!fullBase64) {
        reject(new Error('Audio file appears empty.'));
        return;
      }
      const chunks: string[] = [];
      for (let i = 0; i < fullBase64.length; i += CHUNK_CHAR_SIZE) {
        chunks.push(fullBase64.slice(i, i + CHUNK_CHAR_SIZE));
      }
      resolve(chunks);
    };
    reader.readAsDataURL(file);
  });
}

export function base64ChunksToBlob(chunks: string[], mimeType: string): Blob {
  const parts: BlobPart[] = [];
  let carry = '';
  for (let idx = 0; idx < chunks.length; idx++) {
    const combined = carry + chunks[idx];
    const isLast = idx === chunks.length - 1;
    const alignedLen = isLast ? combined.length : combined.length - (combined.length % 4);
    const slice = combined.slice(0, alignedLen);
    carry = isLast ? '' : combined.slice(alignedLen);

    if (!slice) continue;
    const binary = atob(slice);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    parts.push(bytes);
  }
  return new Blob(parts, { type: mimeType || 'audio/mpeg' });
}

export function base64ChunksToBlobUrl(chunks: string[], mimeType: string): string {
  const blob = base64ChunksToBlob(chunks, mimeType);
  return URL.createObjectURL(blob);
}
