import { strToU8, zipSync } from 'fflate';

/** Builds a Trakt-style ZIP in memory. Values are JSON-encoded unless strings. */
export function makeZip(files: Record<string, unknown>, prefix = ''): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const [name, value] of Object.entries(files)) {
    entries[`${prefix}${name}`] = strToU8(typeof value === 'string' ? value : JSON.stringify(value));
  }
  return zipSync(entries);
}

export const ids = (tmdb: number, imdb = '') => ({
  trakt: tmdb + 1000,
  slug: `work-${tmdb}`,
  tmdb,
  ...(imdb ? { imdb } : {}),
});

export function movie(tmdb: number, title: string, imdb = '') {
  return { title, year: 2024, ids: ids(tmdb, imdb) };
}

export function show(tmdb: number, title: string, airedEpisodes = 10, imdb = '') {
  return { title, year: 2024, aired_episodes: airedEpisodes, ids: ids(tmdb, imdb) };
}

export function episode(season: number, number: number, title: string, tmdb?: number) {
  return {
    title,
    season,
    number,
    ids: { trakt: tmdb ? tmdb + 5000 : 1, ...(tmdb ? { tmdb } : {}) },
  };
}

/** A small export that exercises every supported Trakt file type. */
export function makeExport(): Record<string, unknown> {
  const showA = show(100, 'Alpha Show', 2, 'tt100');
  const showB = show(200, 'Beta Show', 4, 'tt200');
  const showC = show(300, 'Gamma Show', 1);
  return {
    'user-profile.json': { username: 'tester', name: 'Test User' },
    'watched-movies.json': [
      { last_watched_at: '2024-05-02T10:00:00.000Z', last_updated_at: '2024-05-03T10:00:00.000Z', plays: 1, movie: movie(1, 'First Movie', 'tt001') },
      { last_watched_at: '2024-04-01T10:00:00.000Z', plays: 2, movie: movie(2, 'Second Movie') },
      // This row has no usable id and must be skipped with a warning.
      { last_watched_at: '2024-04-01T10:00:00.000Z', movie: { title: 'No IDs', ids: {} } },
    ],
    'watched-shows.json': [
      { last_watched_at: '2024-06-10T12:00:00.000Z', plays: 2, show: showA },
      { last_watched_at: '2024-06-01T12:00:00.000Z', plays: 4, show: showB },
    ],
    'watched-history-1.json': [
      // Rewatch of the same episode, plus the second episode of Alpha Show.
      { watched_at: '2024-06-01T10:00:00.000Z', action: 'watch', type: 'episode', show: showA, episode: episode(1, 1, 'Pilot', 1001) },
      { watched_at: '2024-06-05T10:00:00.000Z', action: 'watch', type: 'episode', show: showA, episode: episode(1, 1, 'Pilot', 1001) },
      { watched_at: '2024-06-10T12:00:00.000Z', action: 'watch', type: 'episode', show: showA, episode: episode(1, 2, 'Second', 1002) },
      { watched_at: '2024-05-20T08:00:00.000Z', action: 'checkin', type: 'episode', show: showB, episode: episode(1, 1, 'One', 2001) },
      { watched_at: '2024-05-21T08:00:00.000Z', action: 'watch', type: 'episode', show: showB, episode: episode(1, 2, 'Two', 2002) },
      // A movie that is missing from watched-movies.json.
      { watched_at: '2024-03-01T09:00:00.000Z', action: 'watch', type: 'movie', movie: movie(3, 'History Movie') },
    ],
    'watched-history-2.json': [
      { watched_at: '2024-06-02T09:00:00.000Z', action: 'watch', type: 'episode', show: showC, episode: episode(1, 1, 'Only') },
    ],
    'lists-watchlist.json': [
      { type: 'movie', rank: 1, listed_at: '2024-07-02T00:00:00.000Z', movie: movie(20, 'Later Movie') },
      { type: 'movie', rank: 2, listed_at: '2024-07-01T00:00:00.000Z', movie: movie(20, 'Later Movie') },
      { type: 'show', listed_at: '2024-07-03T00:00:00.000Z', show: show(21, 'Later Show', 8) },
    ],
    'lists-favorites.json': [{ type: 'show', listed_at: '2024-01-01T00:00:00.000Z', show: showB }],
    'ratings-movies.json': [
      { rated_at: '2024-05-04T00:00:00.000Z', rating: 9, type: 'movie', movie: movie(1, 'First Movie', 'tt001') },
      { rated_at: '2024-05-04T00:00:00.000Z', rating: 11, type: 'movie', movie: movie(2, 'Second Movie') },
    ],
    'ratings-shows.json': [
      { rated_at: '2024-06-11T00:00:00.000Z', rating: 8, type: 'show', show: showB },
    ],
    'ratings-seasons.json': [
      { rated_at: '2024-06-12T00:00:00.000Z', rating: 7, type: 'season', show: showB, season: { number: 2, ids: { tmdb: 20002 } } },
    ],
    'ratings-episodes.json': [
      { rated_at: '2024-06-13T00:00:00.000Z', rating: 10, type: 'episode', show: showB, episode: episode(1, 2, 'Two', 2002) },
    ],
    'comments-movies.json': [
      { type: 'movie', movie: movie(2, 'Second Movie'), comment: { comment: '  A movie comment.  ', spoiler: true, created_at: '2024-05-05T00:00:00.000Z' } },
    ],
    'comments-shows.json': [
      { type: 'show', show: showB, comment: { comment: 'A show comment.', spoiler: false, created_at: '2024-06-14T00:00:00.000Z' } },
    ],
    'comments-seasons.json': [
      { type: 'season', show: showB, season: { number: 2, ids: { tmdb: 20002 } }, comment: { comment: 'A season comment.', created_at: '2024-06-15T00:00:00.000Z' } },
    ],
    'comments-episodes.json': [
      { type: 'episode', show: showB, episode: episode(1, 2, 'Two', 2002), comment: { comment: 'An episode comment.', spoiler: true, created_at: '2024-06-16T00:00:00.000Z' } },
      { type: 'episode', show: showB, episode: episode(1, 2, 'Two', 2002), comment: { comment: '   ', created_at: '2024-06-16T00:00:00.000Z' } },
    ],
    'occurrence-only.json': [],
    'collection-shows.json': [{ show: showA }],
    'collection-episodes.json': [{ episode: episode(1, 1, 'Pilot') }, { episode: episode(1, 2, 'Second') }],
    'likes-comments.json': [{}],
    'network-followers.json': [{}, {}],
    'lists-lists.json': [{ name: 'My list' }],
  };
}
