import os from 'node:os';
import { defineConfig } from '@playwright/test';

const endereco = 'http://127.0.0.1:4173/minhascartas/';

// Simular toque sem trocar o motor: tudo roda no Edge já instalado na máquina.
const comToque = { hasTouch: true, isMobile: true, deviceScaleFactor: 2 };

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  timeout: 45_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  workers: Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2))),
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: endereco,
    channel: 'msedge',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    serviceWorkers: 'block',
    actionTimeout: 8_000,
    navigationTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects: [
    { name: 'celular', use: { viewport: { width: 390, height: 844 }, ...comToque } },
    { name: 'tablet', use: { viewport: { width: 820, height: 1180 }, ...comToque } },
    { name: 'computador', use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: 'node scripts/servir.mjs',
    url: endereco,
    reuseExistingServer: !process.env.CI,
    timeout: 20_000,
  },
});
