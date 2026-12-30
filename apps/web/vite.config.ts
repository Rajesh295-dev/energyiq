import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function validateProductionApiBaseUrl(rawValue: string | undefined): void {
  const value = rawValue?.trim() ?? '';
  if (!value) {
    throw new Error(
      'Production build failed: VITE_API_BASE_URL is required (use "same-origin" for Cloudflare Worker deployments or an explicit http(s) origin).',
    );
  }
  if (value.toLowerCase() === 'same-origin') {
    return;
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(
      `Production build failed: VITE_API_BASE_URL="${value}" is invalid. Use "same-origin" or a valid absolute http(s) URL.`,
    );
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(
      `Production build failed: VITE_API_BASE_URL="${value}" must use http:, https:, or "same-origin".`,
    );
  }
}

export default defineConfig(({ command, mode }) => {
  if (command === 'build' && mode === 'production') {
    const fileEnv = loadEnv(mode, process.cwd(), 'VITE_');
    const apiBaseUrl = process.env.VITE_API_BASE_URL ?? fileEnv.VITE_API_BASE_URL;
    validateProductionApiBaseUrl(apiBaseUrl);
  }

  return {
    plugins: [react(), tailwindcss()],
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      css: false,
    },
  };
});
