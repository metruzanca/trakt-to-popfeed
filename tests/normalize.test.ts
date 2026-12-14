import { describe, expect, test } from 'vitest';

import { normalizeTrakt } from '../src/lib/trakt/normalize';
import { readTraktZip } from '../src/lib/trakt/readZip';
import { makeExport, makeZip } from './helpers';

describe('readTraktZip', () => {
  test('reads known JSON files, including files inside a folder', () => {
    const zip = makeZip({ 'user-profile.json': { username: 'tester' }, 'unrelated.txt': 'ignored' }, 'trakt-export/');
    const read = readTraktZip(zip);
    expect([...read.files.keys()]).toEqual(['user-profile.json']);
    expect(read.warnings).toEqual([]);
  });

  test('rejects a ZIP that is not a Trakt export', () => {
    const zip = makeZip({ 'notes.txt': 'hello' });
    expect(() => readTraktZip(zip)).toThrow(/does not look like a Trakt export/);
  });

  test('rejects bytes that are not a ZIP', () => {
    expect(() => readTraktZip(new Uint8Array([1, 2, 3, 4]))).toThrow(/Could not read this ZIP/);
    expect(() => readTraktZip(new Uint8Array())).toThrow(/empty/);
  });
});

describe('normalizeTrakt', () => {
  const normalized = normalizeTrakt(readTraktZip(makeZip(makeExport())));

  test('merges watched movies, shows, and deduplicated history', () => {
    expect(normalized.profile).toEqual({ username: 'tester', name: 'Test User' });
    expect(normalized.watchedMovies.map((entry) => entry.target.title)).toEqual([
      'First Movie',
      'History Movie',
      'Second Movie',
    ]);

    const alpha = normalized.watchedShows.find((entry) => entry.target.title === 'Alpha Show')!;
    expect(alpha.episodes).toEqual([
      { seasonNumber: 1, episodeNumber: 1, tmdbId: '1001', watchedAt: '2024-06-05T10:00:00.000Z' },
      { seasonNumber: 1, episodeNumber: 2, tmdbId: '1002', watchedAt: '2024-06-10T12:00:00.000Z' },
    ]);
    expect(alpha.firstWatchedAt).toBe('2024-06-01T10:00:00.000Z');
    expect(alpha.lastWatchedAt).toBe('2024-06-10T12:00:00.000Z');
    expect(alpha.airedEpisodes).toBe(2);

    const gamma = normalized.watchedShows.find((entry) => entry.target.title === 'Gamma Show')!;
    expect(gamma.episodes).toHaveLength(1);
  });

  test('builds watchlist, favorites, ratings, and comments with Popfeed identifiers', () => {
    expect(normalized.watchlist.map((entry) => entry.target.title)).toEqual(['Later Movie', 'Later Show']);
    expect(normalized.favorites).toHaveLength(1);
    expect(normalized.ratings.map((entry) => [entry.target.kind, entry.target.title, entry.rating])).toEqual([
      ['tv_show', 'Beta Show', 8],
      ['tv_episode', 'Beta Show - S1E2 - Two', 10],
      ['tv_season', 'Beta Show - Season 2', 7],
      ['movie', 'First Movie', 9],
    ]);

    const season = normalized.ratings.find((entry) => entry.target.kind === 'tv_season')!;
    expect(season.target.identifiers).toEqual({ tmdbTvSeriesId: '200', seasonNumber: 2, tmdbId: '20002' });

    expect(normalized.comments.map((entry) => [entry.target.title, entry.text, entry.spoiler])).toEqual([
      ['Second Movie', 'A movie comment.', true],
      ['Beta Show', 'A show comment.', false],
      ['Beta Show - Season 2', 'A season comment.', false],
      ['Beta Show - S1E2 - Two', 'An episode comment.', true],
    ]);
  });

  test('reports skipped rows and excluded data instead of hiding them', () => {
    expect(normalized.warnings).toEqual([
      'watched-movies.json: skipped "No IDs" because it has no TMDb or IMDb id.',
      'ratings-movies.json: skipped a rating of 11 because Popfeed ratings are whole numbers from 0 to 10.',
    ]);
    expect(normalized.excluded.map((group) => group.label)).toEqual([
      'Collection ownership',
      'Custom Trakt lists',
      'Likes',
      'Trakt network',
    ]);
  });

  test('turns malformed files into warnings', () => {
    const zip = makeZip({
      'user-profile.json': { username: 'tester' },
      'watched-movies.json': '{not json',
      'watched-shows.json': { not: 'an array' },
    });
    const result = normalizeTrakt(readTraktZip(zip));
    expect(result.watchedMovies).toEqual([]);
    expect(result.warnings).toEqual([
      'watched-movies.json is not valid JSON, so it was skipped.',
      'watched-shows.json is not a list, so it was skipped.',
    ]);
  });
});
