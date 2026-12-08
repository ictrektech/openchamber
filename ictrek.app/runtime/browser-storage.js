(() => {
  const prefix = `openchamber/${window.__OPENCHAMBER_RUNTIME_KEY__}/`;
  function scopedStorage(storage) {
    const keys = () => Array.from({ length: storage.length }, (_, i) => storage.key(i))
      .filter(key => key?.startsWith(prefix)).map(key => key.slice(prefix.length));
    return {
      get length() { return keys().length; },
      key: index => keys()[index] ?? null,
      getItem: key => storage.getItem(prefix + key),
      setItem: (key, value) => storage.setItem(prefix + key, value),
      removeItem: key => storage.removeItem(prefix + key),
      clear: () => keys().forEach(key => storage.removeItem(prefix + key)),
    };
  }

  for (const key of ["localStorage", "sessionStorage"]) {
    const backend = window[key];
    const storage = scopedStorage(backend);
    Object.defineProperty(window, key, { value: new Proxy(storage, {
      get: (target, key) => Reflect.has(target, key) ?
        target[key] : target.getItem(String(key)) ?? undefined,
      set: (target, key, value) => { target.setItem(String(key), value); return true; },
      deleteProperty: (target, key) => { target.removeItem(String(key)); return true; },
    }) });
  }

  const indexedDB = window.indexedDB;
  if (indexedDB) {
    for (const method of ["open", "deleteDatabase"]) {
      const original = indexedDB[method].bind(indexedDB);
      Object.defineProperty(indexedDB, method, { value: (name, ...args) => original(prefix + name, ...args) });
    }
  }

  const BroadcastChannel = window.BroadcastChannel;
  if (BroadcastChannel) {
    window.BroadcastChannel = class extends BroadcastChannel {
      constructor(name) { super(prefix + name); }
    };
  }
})();
