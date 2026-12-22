import type { DBCore, DBCoreCursor, Middleware } from 'dexie';

// Some engines refuse Blob/File values in IndexedDB (Safari private browsing, ephemeral WebKit).
// There, local files are stored as raw bytes and turned back into File objects when read.

const MARK = '__mofBlob';
type EncodedBlob = { [MARK]: 1; bytes: ArrayBuffer; type: string; name?: string; lastModified?: number };

// Bytes already in memory for a Blob, so encoding can stay synchronous inside a transaction.
const knownBytes = new WeakMap<Blob, ArrayBuffer>();
let blobsStorable: boolean | undefined;
let probe: Promise<boolean> | undefined;

export function canStoreBlobs(): Promise<boolean> {
  probe ??= new Promise<boolean>(resolve => {
    const name = 'myopenflux-blob-probe';
    let settled = false;
    const done = (result: boolean) => {
      // A failed put can still be followed by `complete`: the first outcome wins.
      if (settled) return;
      settled = true;
      blobsStorable = result;
      resolve(result);
      try { indexedDB.deleteDatabase(name); } catch { /* best effort */ }
    };
    try {
      const open = indexedDB.open(name, 1);
      open.onupgradeneeded = () => open.result.createObjectStore('probe');
      open.onerror = () => done(false);
      open.onsuccess = () => {
        const database = open.result;
        try {
          const transaction = database.transaction('probe', 'readwrite');
          transaction.objectStore('probe').put(new Blob(['probe']), 'blob');
          transaction.oncomplete = () => { database.close(); done(true); };
          transaction.onerror = transaction.onabort = () => { done(false); database.close(); };
        } catch {
          database.close();
          done(false);
        }
      };
    } catch {
      done(false);
    }
  });
  return probe;
}

function fileFromBytes(bytes: ArrayBuffer, name: string, options: FilePropertyBag): File {
  const file = new File([bytes], name, options);
  knownBytes.set(file, bytes);
  return file;
}

/** Copies a file's bytes so the stored copy no longer depends on the original on disk. */
export async function copyFileBytes(file: File): Promise<File> {
  const bytes = await file.arrayBuffer();
  return fileFromBytes(bytes, file.name, { type: file.type, lastModified: file.lastModified });
}

/** Returns a file that can be written to IndexedDB on this engine (reads its bytes only when needed). */
export async function storableFile(file: File): Promise<File> {
  if (knownBytes.has(file) || await canStoreBlobs()) return file;
  return copyFileBytes(file);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isEncoded(value: unknown): value is EncodedBlob {
  return isPlainObject(value) && value[MARK] === 1 && value.bytes instanceof ArrayBuffer;
}

function transform(value: unknown, change: (value: unknown) => unknown | undefined): unknown {
  const replaced = change(value);
  if (replaced !== undefined) return replaced;
  if (Array.isArray(value)) {
    let copy: unknown[] | undefined;
    value.forEach((item, index) => {
      const next = transform(item, change);
      if (next !== item) (copy ??= value.slice())[index] = next;
    });
    return copy ?? value;
  }
  if (isPlainObject(value)) {
    let copy: Record<string, unknown> | undefined;
    for (const [key, item] of Object.entries(value)) {
      const next = transform(item, change);
      if (next !== item) (copy ??= { ...value })[key] = next;
    }
    return copy ?? value;
  }
  return value;
}

function encode(value: unknown) {
  return transform(value, item => {
    if (!(item instanceof Blob)) return undefined;
    const bytes = knownBytes.get(item);
    if (!bytes) return item;
    const encoded: EncodedBlob = { [MARK]: 1, bytes, type: item.type };
    if (item instanceof File) Object.assign(encoded, { name: item.name, lastModified: item.lastModified });
    return encoded;
  });
}

function decode(value: unknown) {
  return transform(value, item => {
    if (item instanceof Blob) return item;
    if (!isEncoded(item)) return undefined;
    if (item.name === undefined) {
      const blob = new Blob([item.bytes], { type: item.type });
      knownBytes.set(blob, item.bytes);
      return blob;
    }
    return fileFromBytes(item.bytes, item.name, { type: item.type, lastModified: item.lastModified });
  });
}

function decodingCursor(cursor: DBCoreCursor): DBCoreCursor {
  return Object.create(cursor, { value: { get: () => decode(cursor.value) } });
}

export const blobFallback: Middleware<DBCore> = {
  stack: 'dbcore',
  name: 'mofBlobFallback',
  create(down) {
    return {
      ...down,
      table(name) {
        const table = down.table(name);
        return {
          ...table,
          mutate(request) {
            if ((request.type === 'add' || request.type === 'put') && blobsStorable !== true) {
              return table.mutate({ ...request, values: request.values.map(encode) });
            }
            return table.mutate(request);
          },
          get: async request => decode(await table.get(request)),
          getMany: async request => (await table.getMany(request)).map(decode),
          query: async request => {
            const response = await table.query(request);
            return request.values ? { ...response, result: response.result.map(decode) } : response;
          },
          openCursor: async request => {
            const cursor = await table.openCursor(request);
            return cursor && request.values !== false ? decodingCursor(cursor) : cursor;
          },
        };
      },
    };
  },
};
