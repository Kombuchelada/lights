import { defineConfig, devices } from '@playwright/test';

// The smoke runs the real stack: the ASP.NET server plus both dev front-ends,
// whose proxies point at it via API_PROXY_TARGET. The ports default off the dev
// ones (5000/4200/5173) so a running dev stack is never reused or clobbered;
// override them with E2E_SERVER_PORT / E2E_CONTROLLER_PORT / E2E_CLIENT_PORT.
const serverPort = Number(process.env.E2E_SERVER_PORT ?? 5100);
const controllerPort = Number(process.env.E2E_CONTROLLER_PORT ?? 4300);
const clientPort = Number(process.env.E2E_CLIENT_PORT ?? 5273);

const serverUrl = `http://localhost:${serverPort}`;
const controllerUrl = `http://localhost:${controllerPort}`;
const clientUrl = `http://localhost:${clientPort}`;
const proxyEnv = { API_PROXY_TARGET: serverUrl };
// Start fresh by default: anything already on these ports may be another
// worktree's stack. E2E_REUSE=1 reuses running servers (faster local reruns).
const reuseExistingServer = process.env.E2E_REUSE === '1';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // The two front-ends live on different origins; the spec reads them from here.
  metadata: { controllerUrl, clientUrl },
  webServer: [
    {
      name: 'server',
      command: 'dotnet run --project ../server/Lumessa.Api --no-launch-profile',
      url: `${serverUrl}/healthz`,
      env: {
        ASPNETCORE_URLS: serverUrl,
        ASPNETCORE_ENVIRONMENT: 'Development',
        Client__BaseUrl: clientUrl,
      },
      reuseExistingServer,
      timeout: 180_000,
    },
    {
      name: 'controller',
      command: `npx ng serve --port ${controllerPort}`,
      cwd: '../apps/management',
      url: controllerUrl,
      env: { ...proxyEnv, NG_CLI_ANALYTICS: 'false' },
      reuseExistingServer,
      timeout: 180_000,
    },
    {
      name: 'client',
      command: `npx vite --port ${clientPort} --strictPort`,
      cwd: '../apps/client',
      url: clientUrl,
      env: proxyEnv,
      reuseExistingServer,
      timeout: 120_000,
    },
  ],
});
