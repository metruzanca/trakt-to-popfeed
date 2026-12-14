export type MediaKind = 'movie' | 'tv_show' | 'tv_season' | 'tv_episode';

export interface Identifiers {
  imdbId?: string;
  tmdbId?: string;
  tmdbTvSeriesId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
}

export interface WorkTarget {
  kind: MediaKind;
  identifiers: Identifiers;
  title: string;
  /** Stable key used to deduplicate Trakt rows and comments. */
  identity: string;
  /** Normalised lookup fields used to match existing Popfeed records. */
  tmdbId?: string;
  imdbId?: string;
  seriesTmdbId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
}

export interface WatchedMovie {
  target: WorkTarget;
  watchedAt?: string;
  lastUpdatedAt?: string;
  plays: number;
}

export interface WatchedEpisode {
  seasonNumber: number;
  episodeNumber: number;
  tmdbId?: string;
  watchedAt?: string;
}

export interface WatchedShow {
  target: WorkTarget;
  airedEpisodes?: number;
  episodes: WatchedEpisode[];
  firstWatchedAt?: string;
  lastWatchedAt?: string;
  plays: number;
}

export interface WatchlistEntry {
  target: WorkTarget;
  listedAt?: string;
  rank?: number;
}

export interface RatingEntry {
  target: WorkTarget;
  rating: number;
  ratedAt?: string;
}

export interface CommentEntry {
  target: WorkTarget;
  text: string;
  spoiler: boolean;
  createdAt?: string;
}

export interface ExcludedGroup {
  label: string;
  detail: string;
}

export interface NormalizedExport {
  profile: { username?: string; name?: string } | null;
  watchedMovies: WatchedMovie[];
  watchedShows: WatchedShow[];
  watchlist: WatchlistEntry[];
  favorites: WatchlistEntry[];
  ratings: RatingEntry[];
  comments: CommentEntry[];
  excluded: ExcludedGroup[];
  warnings: string[];
  sourceFiles: string[];
}

export interface TraktReadResult {
  files: Map<string, string>;
  warnings: string[];
}

/** Show-level key, preferring TMDb because Popfeed records are TMDb-centric. */
export function showIdentity(ids: { tmdbId?: string; imdbId?: string; other?: string }): string | null {
  if (ids.tmdbId) return `tmdb:${ids.tmdbId}`;
  if (ids.imdbId) return `imdb:${ids.imdbId}`;
  if (ids.other) return `other:${ids.other}`;
  return null;
}

export function targetIdentity(kind: MediaKind, identifiers: Identifiers): string | null {
  if (kind === 'movie' || kind === 'tv_show') {
    if (identifiers.tmdbId) return `${kind}:tmdb:${identifiers.tmdbId}`;
    if (identifiers.imdbId) return `${kind}:imdb:${identifiers.imdbId}`;
    return null;
  }
  const series = identifiers.tmdbTvSeriesId;
  if (kind === 'tv_season') {
    if (series && identifiers.seasonNumber != null) return `tv_season:${series}:s${identifiers.seasonNumber}`;
    if (identifiers.tmdbId) return `tv_season:tmdb:${identifiers.tmdbId}`;
    return null;
  }
  if (series && identifiers.seasonNumber != null && identifiers.episodeNumber != null) {
    return `tv_episode:${series}:s${identifiers.seasonNumber}:e${identifiers.episodeNumber}`;
  }
  if (identifiers.tmdbId) return `tv_episode:tmdb:${identifiers.tmdbId}`;
  return null;
}

/** Human label, used in dry-run rows and skip reasons. */
export function kindLabel(kind: MediaKind): string {
  switch (kind) {
    case 'movie':
      return 'Movie';
    case 'tv_show':
      return 'TV show';
    case 'tv_season':
      return 'Season';
    case 'tv_episode':
      return 'Episode';
  }
}
