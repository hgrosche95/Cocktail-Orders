import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { defineConfig, devices } from '@playwright/test'

// End-to-End-Tests gegen echten Server + echte Datenbank (DATABASE_URL muss
// gesetzt und migriert sein, wie fuer die Server-Tests). Eigene Ports, damit
// ein laufender Dev-Server nicht stoert.
//
// Lokal ist DATABASE_URL meist nicht gesetzt: dann dieselbe Datenbank wie der
// Dev-Server aus server/.env nehmen. Nur diese eine Variable - weitere
// Eintraege (z.B. API-Schluessel) sollen den Testserver nicht erreichen. In CI
// ist DATABASE_URL gesetzt und hat Vorrang.
function databaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL
  const envFile = new URL('./server/.env', import.meta.url)
  if (!existsSync(envFile)) return ''
  return parseEnv(readFileSync(envFile, 'utf8')).DATABASE_URL ?? ''
}

const SERVER_PORT = 3101
const FRONTEND_PORT = 5174
export const BARKEEPER_PASSWORD = 'e2e-password'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${FRONTEND_PORT}`,
    trace: 'retain-on-failure',
    ...devices['Pixel 7'],
    // Lokal (z.B. in einer Sandbox mit vorinstalliertem Chromium) laesst sich
    // der Browser ueberschreiben; in CI installiert der Workflow ihn.
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined },
  },
  webServer: [
    {
      command: 'node index.js',
      cwd: 'server',
      url: `http://localhost:${SERVER_PORT}/api/ping`,
      env: {
        PORT: String(SERVER_PORT),
        BARKEEPER_PASSWORD,
        DATABASE_URL: databaseUrl(),
        // Alle E2E-Bestellungen kommen von 127.0.0.1 gegen denselben
        // Serverlauf; das Produktions-Limit (5 pro 10 Minuten) reicht dafuer
        // nicht. Production ohne ORDER_RATE_LIMIT bleibt bei 5.
        ORDER_RATE_LIMIT: '1000',
      },
      reuseExistingServer: false,
    },
    {
      command: `npx vite --port ${FRONTEND_PORT} --strictPort`,
      url: `http://localhost:${FRONTEND_PORT}`,
      env: { VITE_API_URL: `http://localhost:${SERVER_PORT}` },
      reuseExistingServer: false,
    },
  ],
})
