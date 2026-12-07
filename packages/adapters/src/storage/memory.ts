import { AdapterError, type ObjectStore } from '@cgp/contracts';

/** Storage for tests and fake mode: nothing leaves the process. */
export function createMemoryStore(baseUrl = 'https://fake-storage.invalid'): ObjectStore {
  const objects = new Map<string, Uint8Array>();
  const types = new Map<string, string>();
  // No modelUri and no startUpload: no provider can reach process memory, and no browser can
  // PUT into it. Callers fall back to inline bytes and the server-side upload path.
  const store: ObjectStore = {
    key: 'memory',
    publicUrl: (key) => `${baseUrl}/${key}`,
    put(key, data, mimeType) {
      objects.set(key, data);
      types.set(key, mimeType);
      return Promise.resolve({ key, url: store.publicUrl(key), mimeType, bytes: data.byteLength });
    },
    stat(key) {
      const data = objects.get(key);
      return Promise.resolve(
        data ? { bytes: data.byteLength, mimeType: types.get(key) ?? '' } : undefined,
      );
    },
    remove(key) {
      objects.delete(key);
      types.delete(key);
      return Promise.resolve();
    },
    get(key) {
      const data = objects.get(key);
      return data
        ? Promise.resolve(data)
        : Promise.reject(
            new AdapterError({ code: 'HTTP_404', message: 'no such object', category: 'terminal' }),
          );
    },
  };
  return store;
}
