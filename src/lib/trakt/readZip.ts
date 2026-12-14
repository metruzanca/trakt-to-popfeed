import { unzipSync } from 'fflate';

import type { TraktReadResult } from './types';

const MAX_ZIP_BYTES = 40 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 80 * 1024 * 1024;
const MAX_JSON_BYTES = 20 * 1024 * 1024;

const EXACT_FILES = new Set([
  'user-profile.json',
  'watched-movies.json',
  'watched-shows.json',
  'watched-playback.json',
  'ratings-movies.json',
  'ratings-shows.json',
  'ratings-seasons.json',
  'ratings-episodes.json',
  'comments-movies.json',
  'comments-shows.json',
  'comments-seasons.json',
  'comments-episodes.json',
  'lists-watchlist.json',
  'lists-favorites.json',
  'lists-lists.json',
  'collection-movies.json',
  'collection-shows.json',
  'collection-episodes.json',
  'likes-comments.json',
  'likes-lists.json',
  'network-followers.json',
  'network-following.json',
  'network-friends.json',
  'network-followers-requests.json',
  'notes-movies.json',
  'notes-shows.json',
  'notes-seasons.json',
  'notes-episodes.json',
  'notes-people.json',
  'notes-activities.json',
  'notes-collection_items.json',
  'notes-ratings.json',
]);

/** Trakt export JSON files we understand. Everything else in the ZIP is ignored. */
export function isTraktJsonFile(name: string): boolean {
  return EXACT_FILES.has(name) || /^watched-history-\d+\.json$/.test(name);
}

function baseName(path: string): string {
  const parts = path.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

function looksLikeTraktExport(files: Map<string, string>): boolean {
  for (const name of files.keys()) {
    if (
      name === 'user-profile.json' ||
      name === 'watched-movies.json' ||
      name === 'watched-shows.json' ||
      name.startsWith('watched-history-') ||
      name === 'lists-watchlist.json' ||
      name.startsWith('ratings-') ||
      name.startsWith('comments-')
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Reads the Trakt JSON files out of a ZIP entirely in memory. The archive is
 * never sent anywhere. Size limits run before decompression so a hostile ZIP
 * cannot exhaust the tab.
 */
export function readTraktZip(input: Uint8Array): TraktReadResult {
  if (input.byteLength === 0) throw new Error('That file is empty.');
  if (input.byteLength > MAX_ZIP_BYTES) {
    throw new Error('That ZIP is larger than 40 MB. Trakt exports are usually a few megabytes.');
  }

  let declaredBytes = 0;
  let limitMessage = '';

  let extracted: Record<string, Uint8Array>;
  try {
    extracted = unzipSync(input, {
      filter: (file) => {
        const name = baseName(file.name);
        if (file.name.endsWith('/') || !isTraktJsonFile(name)) return false;
        declaredBytes += file.originalSize;
        if (declaredBytes > MAX_UNCOMPRESSED_BYTES) {
          limitMessage = 'This ZIP expands to more than 80 MB, which is too large to import.';
          return false;
        }
        if (file.originalSize > MAX_JSON_BYTES) {
          limitMessage = `${name} is larger than 20 MB, which is too large to import.`;
          return false;
        }
        return true;
      },
    });
  } catch (err) {
    console.warn('failed to unzip Trakt export:', err);
    throw new Error('Could not read this ZIP file. Make sure it is a valid, unencrypted Trakt export.');
  }

  if (limitMessage) throw new Error(limitMessage);

  const decoder = new TextDecoder('utf-8');
  const files = new Map<string, string>();
  const warnings: string[] = [];

  for (const [path, bytes] of Object.entries(extracted)) {
    const name = baseName(path);
    if (files.has(name)) {
      warnings.push(`The archive contains more than one ${name}; using the first one.`);
      continue;
    }
    try {
      files.set(name, decoder.decode(bytes));
    } catch {
      warnings.push(`Could not decode ${name} as UTF-8; skipped it.`);
    }
  }

  if (!looksLikeTraktExport(files)) {
    throw new Error(
      'This ZIP does not look like a Trakt export. Request a data export from Trakt and upload the ZIP it sends you.',
    );
  }

  return { files, warnings };
}
