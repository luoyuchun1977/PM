import "@testing-library/jest-dom";

// Node 22+ defines its own localStorage global (empty unless --localstorage-file
// is set), which hides jsdom's. Point the global back at jsdom's storage.
declare const jsdom: { window: Window };
Object.defineProperty(globalThis, "localStorage", {
  value: jsdom.window.localStorage,
  configurable: true,
});
