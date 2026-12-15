import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vitest/config';
import solidPlugin from 'vite-plugin-solid';
import devtools from 'solid-devtools/vite';

import { buildClientMetadata, CLIENT_METADATA_PATH } from './src/lib/atproto/config';

/** Local fallback when RAILWAY_PUBLIC_DOMAIN is not set at build time. */
const LOCAL_ORIGIN = 'http://localhost:3000';

/** `example.com`, `https://example.com`, or `localhost:3000` to an origin. Empty when unusable. */
function normalizeOrigin(value: string | undefined): string {
  const raw = (value ?? '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  const hasScheme = /^https?:\/\//i.test(raw);
  const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(raw);
  try {
    return new URL(hasScheme ? raw : isLocal ? `http://${raw}` : `https://${raw}`).origin;
  } catch {
    return '';
  }
}

/**
 * The auth server fetches the OAuth metadata document by URL, so the generated
 * document must carry the deployed origin. Railway always passes
 * RAILWAY_PUBLIC_DOMAIN at build time. The app itself uses the page's runtime
 * origin; nothing here is baked into links or hardcoded to a deployment.
 */
function resolveMetadataOrigin(): { origin: string; fromPlatform: boolean } {
  const platformOrigin = normalizeOrigin(process.env.RAILWAY_PUBLIC_DOMAIN);
  if (platformOrigin) return { origin: platformOrigin, fromPlatform: true };
  return { origin: LOCAL_ORIGIN, fromPlatform: false };
}

function oauthMetadataPlugin(): Plugin {
  let outDir = '';
  return {
    name: 'oauth-client-metadata',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle: async () => {
      const { origin, fromPlatform } = resolveMetadataOrigin();
      if (!fromPlatform) {
        console.info(
          `\n[oauth] RAILWAY_PUBLIC_DOMAIN is not set; OAuth metadata points at ${LOCAL_ORIGIN}.\n`,
        );
      }
      const metadata = buildClientMetadata(origin);
      await mkdir(outDir, { recursive: true });
      await writeFile(path.join(outDir, CLIENT_METADATA_PATH), JSON.stringify(metadata, null, 2) + '\n');
    },
  };
}

export default defineConfig({
  plugins: [
    ...(process.env.VITEST ? [] : [oauthMetadataPlugin()]),
    devtools(),
    solidPlugin(),
    tailwindcss(),
  ],
  server: {
    // Binding all interfaces keeps the dev server reachable over Tailscale.
    // OAuth loopback still expects the page at http://127.0.0.1:3000.
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
  build: {
    target: 'esnext',
  },
});
