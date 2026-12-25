const values = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
    clear: () => values.clear(),
  },
});
globalThis.window = { location: { origin: 'http://localhost:5173' } };
beforeEach(() => localStorage.clear());
