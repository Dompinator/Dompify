const DB_NAME = 'rds_audio_vault_v1';
const STORE_NAME = 'audio_blobs';
export const MAX_FIRESTORE_AUDIO_BYTES = 65 * 1024 * 1024; // 65 MB raw .mp3 / .m4a
export const MAX_FIRESTORE_CHUNKS = 150;
// Multiple of 4 so each chunk can be decoded cleanly without padding misalignment
const CHUNK_CHAR_SIZE = 700_000;

const IDB_TIMEOUT_MS = 1500;

function openAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    let settled = false;
    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    };
    const timer = setTimeout(() => {
      finishErr(new Error('IndexedDB open timed out'));
    }, IDB_TIMEOUT_MS);

    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onblocked = () => {
      finishErr(new Error('IndexedDB blocked by another tab'));
    };
    req.onsuccess = () => {
      if (settled) {
        try {
          req.result.close();
        } catch {
          // Ignore close errors
        }
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve(req.result);
    };
    req.onerror = () => {
      finishErr(req.error || new Error('IndexedDB open failed'));
    };
  });
}

export async function saveAudioBlobLocally(trackId: string, blob: Blob): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('IndexedDB write timeout')), IDB_TIMEOUT_MS);
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, trackId);
      tx.oncomplete = () => {
        clearTimeout(timer);
        resolve();
      };
      tx.onerror = () => {
        clearTimeout(timer);
        reject(tx.error);
      };
      tx.onabort = () => {
        clearTimeout(timer);
        reject(tx.error || new Error('IndexedDB write aborted'));
      };
    });
  } catch {
    // Graceful no-op in restricted browsing contexts
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore close errors
    }
  }
}

export async function getLocalAudioBlob(trackId: string): Promise<Blob | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openAudioDb();
    return await new Promise<Blob | null>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('IndexedDB read timeout')), IDB_TIMEOUT_MS);
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(trackId);
      req.onsuccess = () => {
        clearTimeout(timer);
        resolve((req.result as Blob) ?? null);
      };
      req.onerror = () => {
        clearTimeout(timer);
        reject(req.error);
      };
    });
  } catch {
    return null;
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore close errors
    }
  }
}

export async function deleteLocalAudioBlob(trackId: string): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('IndexedDB delete timeout')), IDB_TIMEOUT_MS);
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(trackId);
      tx.oncomplete = () => {
        clearTimeout(timer);
        resolve();
      };
      tx.onerror = () => {
        clearTimeout(timer);
        reject(tx.error);
      };
      tx.onabort = () => {
        clearTimeout(timer);
        reject(tx.error || new Error('IndexedDB delete aborted'));
      };
    });
  } catch {
    // Ignore cleanup errors
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore close errors
    }
  }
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
