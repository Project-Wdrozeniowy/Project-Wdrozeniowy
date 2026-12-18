import '@testing-library/jest-dom';
import { beforeEach, vi } from 'vitest';

// Unit tests never reach a network: a fetch nobody mocked fails at once, in every test.
beforeEach(() => {
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('The network is off in unit tests')));
});

vi.mock('react-router', async () => (await import('./routerMock')).routerMock());

class LocalStorageMock implements Storage {
  private store: Record<string, string> = {};

  get length() {
    return Object.keys(this.store).length;
  }

  clear() {
    this.store = {};
  }

  getItem(key: string): string | null {
    return this.store[key] ?? null;
  }

  setItem(key: string, value: string) {
    this.store[key] = String(value);
  }

  removeItem(key: string) {
    delete this.store[key];
  }

  key(index: number): string | null {
    return Object.keys(this.store)[index] ?? null;
  }
}

Object.defineProperty(globalThis, 'localStorage', {
  value: new LocalStorageMock(),
  writable: true,
});
