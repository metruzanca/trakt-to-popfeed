import fs from 'node:fs/promises';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vitest/config';
import solidPlugin from 'vite-plugin-solid';
import devtools from 'solid-devtools/vite';

import { buildClientMetadata, CLIENT_METADATA_PATH } from './src/lib/atproto/config';

const FALLBACK_ORIGIN = 'http://localhost:3000';

function normalizeOrigin(value: string | undefined): string {
  const raw = (value ?? '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).origin;
  } catch {
    return '';
  }
}

/**
 * Where the OAuth metadata document will be served from. The app itself always
 * uses the page's runtime origin; this is only needed by the auth server, which
 * fetches the metadata document by URL. Hosts usually expose their own public
 * URL in the environment, so there is nothing for the app to configure.
 */
async function resolveMetadataOrigin(): Promise<string> {
  // Railway exposes the public service domain without a scheme, e.g.
  // `my-app.up.railway.app`. normalizeOrigin() turns it into an https origin.
  for (const key of [
    'APP_ORIGIN',
    'RAILWAY_PUBLIC_DOMAIN',
    'DEPLOY_PRIME_URL',
    'URL',
    'CF_PAGES_URL',
    'VERCEL_PROJECT_PRODUCTION_URL',
  ]) {
    const origin = normalizeOrigin(process.env[key]);
    if (origin && !origin.startsWith('http://localhost') && !origin.startsWith('http://127.0.0.1')) {
      return origin;
    }
  }
  try {
    const cname = (await fs.readFile(path.resolve(process.cwd(), 'public/CNAME'), 'utf8')).trim().split(/\s+/)[0];
    const origin = normalizeOrigin(cname);
    if (origin) return origin;
  } catch {
    // no CNAME, fall through to the local fallback
  }
  return FALLBACK_ORIGIN;
}

function oauthMetadataPlugin(): Plugin {
  let outDir = '';
  return {
    name: 'oauth-client-metadata',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle: async () => {
      const origin = await resolveMetadataOrigin();
      if (origin === FALLBACK_ORIGIN) {
        console.warn(
          '\n[oauth] No public deployment URL found in the environment. ' +
            'oauth-client-metadata.json points at http://localhost:3000; ' +
            'set APP_ORIGIN at build time if this build is served elsewhere.\n',
        );
      }
      const metadata = buildClientMetadata(origin);
      await fs.mkdir(outDir, { recursive: true });
      await fs.writeFile(path.join(outDir, CLIENT_METADATA_PATH), JSON.stringify(metadata, null, 2) + '\n');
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
