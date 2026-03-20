import "@testing-library/jest-dom";

// Mock localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = value; },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; },
  };
})();
Object.defineProperty(window, "localStorage", { value: localStorageMock });

// Mock scrollIntoView (not implemented in jsdom)
window.HTMLElement.prototype.scrollIntoView = () => {};

// Mock crypto.randomUUID
Object.defineProperty(global.crypto, "randomUUID", {
  value: () => Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2),
});

// Silence console.error for expected test warnings
const originalError = console.error;
beforeAll(() => {
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].includes("Warning: An update to")) return;
    originalError(...args);
  };
});
afterAll(() => { console.error = originalError; });
