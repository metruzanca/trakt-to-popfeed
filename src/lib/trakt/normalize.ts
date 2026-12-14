import { z } from 'zod';

import {
  targetIdentity,
  type CommentEntry,
  type ExcludedGroup,
  type Identifiers,
  type MediaKind,
  type NormalizedExport,
  type RatingEntry,
  type TraktReadResult,
  type WatchlistEntry,
  type WatchedEpisode,
  type WatchedMovie,
  type WatchedShow,
  type WorkTarget,
} from './types';

const idValue = z.union([z.string(), z.number()]).nullish();

const idsSchema = z
  .object({
    trakt: idValue,
    slug: z.string().nullish(),
    imdb: z.string().nullish(),
    tmdb: idValue,
    tvdb: idValue,
  })
  .passthrough();

const namedWorkSchema = z
  .object({
    title: z.string(),
    year: z.number().nullish(),
    aired_episodes: z.number().nullish(),
    ids: idsSchema,
  })
  .passthrough();

const episodeSchema = z
  .object({
    title: z.string().nullish(),
    season: z.number(),
    number: z.number(),
    ids: idsSchema,
  })
  .passthrough();

const seasonSchema = z
  .object({
    number: z.number(),
    ids: idsSchema.optional(),
  })
  .passthrough();

const watchedMovieRow = z
  .object({
    last_watched_at: z.string().nullish(),
    last_updated_at: z.string().nullish(),
    plays: z.number().nullish(),
    movie: namedWorkSchema,
  })
  .passthrough();

const watchedShowRow = z
  .object({
    plays: z.number().nullish(),
    last_watched_at: z.string().nullish(),
    last_updated_at: z.string().nullish(),
    show: namedWorkSchema,
  })
  .passthrough();

const historyRow = z
  .object({
    watched_at: z.string().nullish(),
    action: z.string().nullish(),
    type: z.string(),
    movie: namedWorkSchema.optional(),
    show: namedWorkSchema.optional(),
    episode: episodeSchema.optional(),
  })
  .passthrough();

const listRow = z
  .object({
    type: z.string(),
    movie: namedWorkSchema.optional(),
    show: namedWorkSchema.optional(),
    listed_at: z.string().nullish(),
    rank: z.number().nullish(),
  })
  .passthrough();

const ratingRow = z
  .object({
    rating: z.number(),
    rated_at: z.string().nullish(),
    type: z.string().nullish(),
    movie: namedWorkSchema.optional(),
    show: namedWorkSchema.optional(),
    season: z.union([seasonSchema, z.number()]).optional(),
    episode: episodeSchema.optional(),
  })
  .passthrough();

const commentBody = z
  .object({
    comment: z.string(),
    spoiler: z.boolean().nullish(),
    created_at: z.string().nullish(),
    updated_at: z.string().nullish(),
  })
  .passthrough();

const commentRow = z
  .object({
    type: z.string().nullish(),
    movie: namedWorkSchema.optional(),
    show: namedWorkSchema.optional(),
    season: z.union([seasonSchema, z.number()]).optional(),
    episode: episodeSchema.optional(),
    comment: commentBody,
  })
  .passthrough();

const profileSchema = z
  .object({
    username: z.string().nullish(),
    name: z.string().nullish(),
  })
  .passthrough();

interface Ctx {
  files: Map<string, string>;
  warnings: string[];
  warn: (message: string) => void;
}

type NamedWork = z.infer<typeof namedWorkSchema>;
type Episode = z.infer<typeof episodeSchema>;
type Season = { number: number; ids?: { tmdb?: string | number | null } };

function idString(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string' && value.trim()) return value.trim();
  return undefined;
}

function nonNegativeInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;
}

function isoDate(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function parseJson(ctx: Ctx, name: string): unknown {
  const text = ctx.files.get(name);
  if (text == null) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    ctx.warn(`${name} is not valid JSON, so it was skipped.`);
    return undefined;
  }
}

function loadArray<S extends z.ZodType>(ctx: Ctx, name: string, schema: S): z.infer<S>[] {
  const raw = parseJson(ctx, name);
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    ctx.warn(`${name} is not a list, so it was skipped.`);
    return [];
  }
  const out: z.infer<S>[] = [];
  let invalid = 0;
  for (const entry of raw) {
    const parsed = schema.safeParse(entry);
    if (parsed.success) out.push(parsed.data);
    else invalid += 1;
  }
  if (invalid > 0) ctx.warn(`${name}: skipped ${invalid} malformed ${invalid === 1 ? 'entry' : 'entries'}.`);
  return out;
}

function countRows(ctx: Ctx, name: string): number {
  const raw = parseJson(ctx, name);
  if (raw === undefined) return 0;
  if (!Array.isArray(raw)) {
    ctx.warn(`${name} is not a list, so it was skipped.`);
    return 0;
  }
  return raw.length;
}

function movieTarget(ctx: Ctx, movie: NamedWork, file: string): WorkTarget | null {
  const tmdbId = idString(movie.ids.tmdb);
  const imdbId = idString(movie.ids.imdb);
  const ids: Identifiers = { ...(tmdbId ? { tmdbId } : {}), ...(imdbId ? { imdbId } : {}) };
  const identity = targetIdentity('movie', ids);
  if (!identity) {
    ctx.warn(`${file}: skipped "${movie.title}" because it has no TMDb or IMDb id.`);
    return null;
  }
  return { kind: 'movie', identifiers: ids, title: movie.title.trim(), identity, tmdbId, imdbId };
}

function showTarget(ctx: Ctx, show: NamedWork, file: string): WorkTarget | null {
  const tmdbId = idString(show.ids.tmdb);
  const imdbId = idString(show.ids.imdb);
  const ids: Identifiers = { ...(tmdbId ? { tmdbId } : {}), ...(imdbId ? { imdbId } : {}) };
  const identity = targetIdentity('tv_show', ids);
  if (!identity) {
    ctx.warn(`${file}: skipped "${show.title}" because it has no TMDb or IMDb id.`);
    return null;
  }
  return { kind: 'tv_show', identifiers: ids, title: show.title.trim(), identity, tmdbId, imdbId };
}

function seasonTarget(ctx: Ctx, show: NamedWork, seasonInput: Season | number | undefined): WorkTarget | null {
  const season: Season | null =
    typeof seasonInput === 'number'
      ? { number: seasonInput }
      : seasonInput && typeof seasonInput === 'object'
        ? seasonInput
        : null;
  const seriesTmdbId = idString(show.ids.tmdb);
  if (!season || !Number.isInteger(season.number) || !seriesTmdbId) {
    ctx.warn(`Skipped a season of "${show.title}" because the Trakt row is missing its season or series TMDb id.`);
    return null;
  }
  const tmdbId = idString(season.ids?.tmdb);
  const identifiers: Identifiers = {
    tmdbTvSeriesId: seriesTmdbId,
    seasonNumber: season.number,
    ...(tmdbId ? { tmdbId } : {}),
  };
  const identity = targetIdentity('tv_season', identifiers)!;
  return {
    kind: 'tv_season',
    identifiers,
    title: `${show.title.trim()} - Season ${season.number}`,
    identity,
    seriesTmdbId,
    seasonNumber: season.number,
    tmdbId,
  };
}

function episodeTarget(ctx: Ctx, show: NamedWork, episode: Episode): WorkTarget | null {
  const seriesTmdbId = idString(show.ids.tmdb);
  if (!Number.isInteger(episode.season) || !Number.isInteger(episode.number) || !seriesTmdbId) {
    ctx.warn(`Skipped an episode of "${show.title}" because the Trakt row is missing its season, number, or series TMDb id.`);
    return null;
  }
  const tmdbId = idString(episode.ids.tmdb);
  const identifiers: Identifiers = {
    tmdbTvSeriesId: seriesTmdbId,
    seasonNumber: episode.season,
    episodeNumber: episode.number,
    ...(tmdbId ? { tmdbId } : {}),
  };
  const identity = targetIdentity('tv_episode', identifiers)!;
  const episodeTitle = episode.title?.trim();
  return {
    kind: 'tv_episode',
    identifiers,
    title: `${show.title.trim()} - S${episode.season}E${episode.number}${episodeTitle ? ` - ${episodeTitle}` : ''}`,
    identity,
    seriesTmdbId,
    tmdbId,
    seasonNumber: episode.season,
    episodeNumber: episode.number,
  };
}

function earlier(a: string | undefined, b: string | undefined): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return a < b ? a : b;
}

function later(a: string | undefined, b: string | undefined): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

function byTitle<T extends { target: WorkTarget }>(a: T, b: T): number {
  return a.target.title.localeCompare(b.target.title);
}

export function normalizeTrakt(read: TraktReadResult): NormalizedExport {
  const warnings = [...read.warnings];
  const ctx: Ctx = { files: read.files, warnings, warn: (message) => warnings.push(message) };

  // Profile (only used to show whose export this is).
  const rawProfile = parseJson(ctx, 'user-profile.json');
  const parsedProfile = profileSchema.safeParse(rawProfile);
  const profile = parsedProfile.success
    ? {
        ...(parsedProfile.data.username ? { username: parsedProfile.data.username } : {}),
        ...(parsedProfile.data.name ? { name: parsedProfile.data.name } : {}),
      }
    : null;

  // Watched movies: summary rows plus history chunks (history may contain movies
  // that are no longer in the summary, so both are merged).
  const movieMap = new Map<string, WatchedMovie>();
  for (const row of loadArray(ctx, 'watched-movies.json', watchedMovieRow)) {
    const target = movieTarget(ctx, row.movie, 'watched-movies.json');
    if (!target) continue;
    const watchedAt = isoDate(row.last_watched_at) ?? isoDate(row.last_updated_at);
    const existing = movieMap.get(target.identity);
    if (existing) {
      existing.watchedAt = later(existing.watchedAt, watchedAt);
      existing.lastUpdatedAt = later(existing.lastUpdatedAt, isoDate(row.last_updated_at));
      existing.plays = Math.max(existing.plays, nonNegativeInt(row.plays) ?? 0);
    } else {
      movieMap.set(target.identity, {
        target,
        watchedAt,
        lastUpdatedAt: isoDate(row.last_updated_at),
        plays: nonNegativeInt(row.plays) ?? 0,
      });
    }
  }

  // Watched shows, seeded from the summary file.
  interface MutableShow {
    target: WorkTarget;
    airedEpisodes?: number;
    episodes: Map<string, WatchedEpisode>;
    firstWatchedAt?: string;
    lastWatchedAt?: string;
    plays: number;
  }
  const showMap = new Map<string, MutableShow>();
  for (const row of loadArray(ctx, 'watched-shows.json', watchedShowRow)) {
    const target = showTarget(ctx, row.show, 'watched-shows.json');
    if (!target) continue;
    const lastWatchedAt = isoDate(row.last_watched_at) ?? isoDate(row.last_updated_at);
    const existing = showMap.get(target.identity);
    if (existing) {
      existing.airedEpisodes = nonNegativeInt(row.show.aired_episodes) ?? existing.airedEpisodes;
      existing.lastWatchedAt = later(existing.lastWatchedAt, lastWatchedAt);
      existing.plays = Math.max(existing.plays, nonNegativeInt(row.plays) ?? 0);
    } else {
      showMap.set(target.identity, {
        target,
        airedEpisodes: nonNegativeInt(row.show.aired_episodes),
        episodes: new Map(),
        lastWatchedAt,
        plays: nonNegativeInt(row.plays) ?? 0,
      });
    }
  }

  const historyFiles = [...read.files.keys()]
    .filter((name) => /^watched-history-\d+\.json$/.test(name))
    .sort((a, b) => {
      const na = Number(a.match(/(\d+)/)?.[1] ?? 0);
      const nb = Number(b.match(/(\d+)/)?.[1] ?? 0);
      return na - nb;
    });

  const movieHistoryPlays = new Map<string, number>();
  for (const file of historyFiles) {
    for (const row of loadArray(ctx, file, historyRow)) {
      const watchedAt = isoDate(row.watched_at);
      if (row.type === 'movie' && row.movie) {
        const target = movieTarget(ctx, row.movie, file);
        if (!target) continue;
        movieHistoryPlays.set(target.identity, (movieHistoryPlays.get(target.identity) ?? 0) + 1);
        const existing = movieMap.get(target.identity);
        if (existing) {
          existing.watchedAt = later(existing.watchedAt, watchedAt);
        } else {
          movieMap.set(target.identity, {
            target,
            watchedAt,
            plays: 1,
          });
        }
      } else if (row.type === 'episode' && row.show && row.episode) {
        const target = showTarget(ctx, row.show, file);
        if (!target) continue;
        let entry = showMap.get(target.identity);
        if (!entry) {
          entry = {
            target,
            airedEpisodes: nonNegativeInt(row.show.aired_episodes),
            episodes: new Map(),
            plays: 0,
          };
          showMap.set(target.identity, entry);
        }
        const episodeKey = `${row.episode.season}:${row.episode.number}`;
        const tmdbId = idString(row.episode.ids.tmdb);
        const existingEpisode = entry.episodes.get(episodeKey);
        if (existingEpisode) {
          existingEpisode.watchedAt = later(existingEpisode.watchedAt, watchedAt);
          if (!existingEpisode.tmdbId && tmdbId) existingEpisode.tmdbId = tmdbId;
        } else {
          entry.episodes.set(episodeKey, {
            seasonNumber: row.episode.season,
            episodeNumber: row.episode.number,
            ...(tmdbId ? { tmdbId } : {}),
            ...(watchedAt ? { watchedAt } : {}),
          });
        }
        entry.firstWatchedAt = earlier(entry.firstWatchedAt, watchedAt);
        entry.lastWatchedAt = later(entry.lastWatchedAt, watchedAt);
      }
    }
  }

  for (const [identity, plays] of movieHistoryPlays) {
    const movie = movieMap.get(identity);
    if (movie) movie.plays = Math.max(movie.plays, plays);
  }

  const watchedMovies = [...movieMap.values()].sort(byTitle);
  const watchedShows: WatchedShow[] = [...showMap.values()]
    .map((entry) => ({
      target: entry.target,
      ...(entry.airedEpisodes != null ? { airedEpisodes: entry.airedEpisodes } : {}),
      episodes: [...entry.episodes.values()].sort(
        (a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber,
      ),
      ...(entry.firstWatchedAt ? { firstWatchedAt: entry.firstWatchedAt } : {}),
      ...(entry.lastWatchedAt ? { lastWatchedAt: entry.lastWatchedAt } : {}),
      plays: entry.plays,
    }))
    .sort(byTitle);

  // Watchlist and favorites.
  function loadList(file: 'lists-watchlist.json' | 'lists-favorites.json'): WatchlistEntry[] {
    const seen = new Set<string>();
    const out: WatchlistEntry[] = [];
    for (const row of loadArray(ctx, file, listRow)) {
      let target: WorkTarget | null = null;
      if (row.type === 'movie' && row.movie) target = movieTarget(ctx, row.movie, file);
      else if (row.type === 'show' && row.show) target = showTarget(ctx, row.show, file);
      if (!target || seen.has(target.identity)) continue;
      seen.add(target.identity);
      const rank = nonNegativeInt(row.rank);
      const listedAt = isoDate(row.listed_at);
      out.push({ target, ...(listedAt ? { listedAt } : {}), ...(rank != null ? { rank } : {}) });
    }
    return out.sort((a, b) => {
      const byDate = (a.listedAt ?? '').localeCompare(b.listedAt ?? '');
      return byDate || byTitle(a, b);
    });
  }
  const watchlist = loadList('lists-watchlist.json');
  const favorites = loadList('lists-favorites.json');

  // Ratings. Trakt uses 1–10 and Popfeed uses 0–10, so no rescaling is needed.
  const ratingMap = new Map<string, RatingEntry>();
  function collectRatings(file: string, kind: MediaKind): void {
    for (const row of loadArray(ctx, file, ratingRow)) {
      if (!Number.isInteger(row.rating) || row.rating < 1 || row.rating > 10) {
        ctx.warn(`${file}: skipped a rating of ${row.rating} because Popfeed ratings are whole numbers from 0 to 10.`);
        continue;
      }
      let target: WorkTarget | null = null;
      if (kind === 'movie' && row.movie) target = movieTarget(ctx, row.movie, file);
      else if (kind === 'tv_show' && row.show) target = showTarget(ctx, row.show, file);
      else if (kind === 'tv_season' && row.show) target = seasonTarget(ctx, row.show, row.season);
      else if (kind === 'tv_episode' && row.show && row.episode) target = episodeTarget(ctx, row.show, row.episode);
      if (!target) continue;
      const ratedAt = isoDate(row.rated_at);
      const existing = ratingMap.get(target.identity);
      if (!existing || (ratedAt ?? '') > (existing.ratedAt ?? '')) {
        ratingMap.set(target.identity, { target, rating: row.rating, ...(ratedAt ? { ratedAt } : {}) });
      }
    }
  }
  collectRatings('ratings-movies.json', 'movie');
  collectRatings('ratings-shows.json', 'tv_show');
  collectRatings('ratings-seasons.json', 'tv_season');
  collectRatings('ratings-episodes.json', 'tv_episode');
  const ratings = [...ratingMap.values()].sort(byTitle);

  // Comments. Each Trakt comment targets a movie, show, season, or episode.
  const comments: CommentEntry[] = [];
  function collectComments(file: string, kind: MediaKind): void {
    for (const row of loadArray(ctx, file, commentRow)) {
      const text = row.comment.comment.trim();
      if (!text) continue;
      let target: WorkTarget | null = null;
      if (kind === 'movie' && row.movie) target = movieTarget(ctx, row.movie, file);
      else if (kind === 'tv_show' && row.show) target = showTarget(ctx, row.show, file);
      else if (kind === 'tv_season' && row.show) target = seasonTarget(ctx, row.show, row.season);
      else if (kind === 'tv_episode' && row.show && row.episode) target = episodeTarget(ctx, row.show, row.episode);
      if (!target) continue;
      const createdAt = isoDate(row.comment.created_at) ?? isoDate(row.comment.updated_at);
      comments.push({
        target,
        text,
        spoiler: row.comment.spoiler === true,
        ...(createdAt ? { createdAt } : {}),
      });
    }
  }
  collectComments('comments-movies.json', 'movie');
  collectComments('comments-shows.json', 'tv_show');
  collectComments('comments-seasons.json', 'tv_season');
  collectComments('comments-episodes.json', 'tv_episode');
  comments.sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || byTitle(a, b));

  // Data that has no Popfeed library equivalent. Counts are shown in the dry
  // run so nothing disappears silently.
  const excluded: ExcludedGroup[] = [];
  const collectionParts: string[] = [];
  const collectionMovies = countRows(ctx, 'collection-movies.json');
  const collectionShows = countRows(ctx, 'collection-shows.json');
  const collectionEpisodes = countRows(ctx, 'collection-episodes.json');
  if (collectionMovies > 0) collectionParts.push(`${collectionMovies} ${collectionMovies === 1 ? 'movie' : 'movies'}`);
  if (collectionShows > 0) collectionParts.push(`${collectionShows} ${collectionShows === 1 ? 'show' : 'shows'}`);
  if (collectionEpisodes > 0) collectionParts.push(`${collectionEpisodes} ${collectionEpisodes === 1 ? 'episode' : 'episodes'}`);
  if (collectionParts.length > 0) {
    excluded.push({
      label: 'Collection ownership',
      detail: `${collectionParts.join(', ')}. Trakt collection means owned media, not watch history.`,
    });
  }

  const customLists = countRows(ctx, 'lists-lists.json');
  if (customLists > 0) {
    excluded.push({
      label: 'Custom Trakt lists',
      detail: `${customLists} ${customLists === 1 ? 'list is' : 'lists are'} not imported in this version.`,
    });
  }

  const likes = countRows(ctx, 'likes-comments.json') + countRows(ctx, 'likes-lists.json');
  if (likes > 0) {
    excluded.push({
      label: 'Likes',
      detail: `${likes} liked ${likes === 1 ? 'item' : 'items'}. Likes target Trakt posts, so they cannot be recreated here.`,
    });
  }

  const network =
    countRows(ctx, 'network-followers.json') +
    countRows(ctx, 'network-following.json') +
    countRows(ctx, 'network-friends.json') +
    countRows(ctx, 'network-followers-requests.json');
  if (network > 0) {
    excluded.push({
      label: 'Trakt network',
      detail: `${network} follows, followers, or friend entries. Popfeed uses your atproto social graph instead.`,
    });
  }

  const playback = countRows(ctx, 'watched-playback.json');
  if (playback > 0) {
    excluded.push({ label: 'Playback progress', detail: `${playback} paused ${playback === 1 ? 'entry' : 'entries'} cannot be represented.` });
  }

  const notes =
    countRows(ctx, 'notes-movies.json') +
    countRows(ctx, 'notes-shows.json') +
    countRows(ctx, 'notes-seasons.json') +
    countRows(ctx, 'notes-episodes.json') +
    countRows(ctx, 'notes-people.json') +
    countRows(ctx, 'notes-activities.json') +
    countRows(ctx, 'notes-collection_items.json') +
    countRows(ctx, 'notes-ratings.json');
  if (notes > 0) {
    excluded.push({ label: 'Private Trakt notes', detail: `${notes} ${notes === 1 ? 'note was' : 'notes were'} not imported. Only public comments and reviews are included.` });
  }

  return {
    profile: profile && (profile.username || profile.name) ? profile : null,
    watchedMovies,
    watchedShows,
    watchlist,
    favorites,
    ratings,
    comments,
    excluded,
    warnings,
    sourceFiles: [...read.files.keys()].sort(),
  };
}
