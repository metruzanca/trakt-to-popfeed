import { createEffect, createRoot, createSignal } from 'solid-js';

export type Theme = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'popfeed-importer.theme';

function readStoredTheme(): Theme {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === 'light' || value === 'dark' || value === 'system') return value;
  } catch {
    // storage can be unavailable in private modes
  }
  return 'system';
}

const prefersDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;

export const [theme, setTheme] = createSignal<Theme>(readStoredTheme());

export const effectiveTheme = (): 'light' | 'dark' => {
  const value = theme();
  return value === 'system' ? (prefersDark() ? 'dark' : 'light') : value;
};

function applyTheme(): void {
  document.documentElement.classList.toggle('dark', effectiveTheme() === 'dark');
}

createRoot(() => {
  createEffect(() => {
    const value = theme();
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // ignore storage errors
    }
    applyTheme();
  });
});

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (theme() === 'system') applyTheme();
});
