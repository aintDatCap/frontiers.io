import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: './tests/browser',
    outputDir: 'test-results/playwright',
    timeout: 90000,
    workers: 1,
    reporter: 'line',
    use: {
        baseURL: 'http://127.0.0.1:4175',
        channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
        viewport: { width: 1440, height: 900 },
        launchOptions: {
            args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
        },
    },
    webServer: {
        command: 'npm run dev -- --port 4175 --strictPort --bypass-lock',
        url: 'http://127.0.0.1:4175',
        reuseExistingServer: false,
    },
});
