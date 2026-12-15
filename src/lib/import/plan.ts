import { POPFEED, type PopfeedCollection } from '../atproto/config';
import { createTidGenerator } from '../atproto/tid';
import type {
  CommentEntry,
  ExcludedGroup,
  Identifiers,
  MediaKind,
  NormalizedExport,
  WorkTarget,
  WatchedEpisode,
  WatchedShow,
} from '../trakt/types';
import type {
  CreateActionKind,
  ExistingState,
  ImportPlan,
  ParsedWork,
  PlannedAction,
  PlanStats,
  RepoRecord,
  SkippedItem,
} from './types';

export type ListKey =
  | 'watched_movies'
  | 'watched_tv_shows'
  | 'currently_watching_tv_shows'
  | 'movie_watchlist'
  | 'tv_show_watchlist'
  | 'favorites';

export interface ListDef {
  key: ListKey;
  name: string;
  listType: string;
  description: string;
}

/**
 * Popfeed's built-in library lists. Names, descriptions, and listType slugs
 * match what the live app writes and reads; existing lists are reused by slug
 * (or exact name for older records).
 */
export const LIST_DEFS: Record<ListKey, ListDef> = {
  watched_movies: {
    key: 'watched_movies',
    name: 'Watched Movies',
    listType: 'watched_movies',
    description: 'Movies I have watched',
  },
  watched_tv_shows: {
    key: 'watched_tv_shows',
    name: 'Watched Shows',
    listType: 'watched_tv_shows',
    description: 'Shows I have watched',
  },
  currently_watching_tv_shows: {
    key: 'currently_watching_tv_shows',
    name: 'Currently Watching Shows',
    listType: 'currently_watching_tv_shows',
    description: 'Shows I am currently watching',
  },
  movie_watchlist: {
    key: 'movie_watchlist',
    name: 'Movie Watchlist',
    listType: 'movie_watchlist',
    description: 'Movies I want to watch',
  },
  tv_show_watchlist: {
    key: 'tv_show_watchlist',
    name: 'Show Watchlist',
    listType: 'tv_show_watchlist',
    description: 'Shows I want to watch',
  },
  favorites: {
    key: 'favorites',
    name: 'Favorites',
    listType: 'default',
    description: 'Movies and shows I love',
  },
};

const ALL_LIST_KEYS: ListKey[] = [
  'watched_movies',
  'watched_tv_shows',
  'currently_watching_tv_shows',
  'movie_watchlist',
  'tv_show_watchlist',
  'favorites',
];

const WATCHED_SHOW_KEYS: ListKey[] = ['watched_tv_shows', 'currently_watching_tv_shows'];

export interface PlanOptions {
  did: string;
  handle?: string;
  now?: string;
  /** Test seam; defaults to monotonic atproto TIDs starting at the current time. */
  nextRkey?: () => string;
}

interface ResolvedList {
  key: ListKey;
  def: ListDef;
  uri: string;
  isNew: boolean;
  existing?: RepoRecord;
}

interface ExistingItem {
  rec: RepoRecord;
  listKey: ListKey;
  work: ParsedWork;
}

interface ExistingTextRecord {
  rec: RepoRecord;
  work: ParsedWork;
  text: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asString(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function asInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) ? value : undefined;
}

/** Parses the target fields of an existing Popfeed listItem, review, or note. */
export function parseWork(value: unknown): ParsedWork | null {
  const record = asRecord(value);
  if (!record) return null;
  const rawIds = asRecord(record.identifiers) ?? {};
  const identifiers: Identifiers = {};
  const imdbId = asString(rawIds.imdbId);
  const tmdbId = asString(rawIds.tmdbId);
  const seriesTmdbId = asString(rawIds.tmdbTvSeriesId);
  const seasonNumber = asInt(rawIds.seasonNumber);
  const episodeNumber = asInt(rawIds.episodeNumber);
  if (imdbId) identifiers.imdbId = imdbId;
  if (tmdbId) identifiers.tmdbId = tmdbId;
  if (seriesTmdbId) identifiers.tmdbTvSeriesId = seriesTmdbId;
  if (seasonNumber != null) identifiers.seasonNumber = seasonNumber;
  if (episodeNumber != null) identifiers.episodeNumber = episodeNumber;

  const rawKind = asString(record.creativeWorkType);
  const kind =
    rawKind === 'movie' || rawKind === 'tv_show' || rawKind === 'tv_season' || rawKind === 'tv_episode'
      ? (rawKind as MediaKind)
      : undefined;
  return {
    ...(kind ? { kind } : {}),
    identifiers,
    ...(tmdbId ? { tmdbId } : {}),
    ...(imdbId ? { imdbId } : {}),
    ...(seriesTmdbId ? { seriesTmdbId } : {}),
    ...(seasonNumber != null ? { seasonNumber } : {}),
    ...(episodeNumber != null ? { episodeNumber } : {}),
  };
}

/** Whether an existing record describes the same work as a Trakt target. */
export function matchesWork(work: ParsedWork, target: WorkTarget): boolean {
  if (work.kind !== target.kind) return false;

  if (target.kind === 'movie' || target.kind === 'tv_show') {
    const tmdbMatch = Boolean(work.tmdbId && target.tmdbId && work.tmdbId === target.tmdbId);
    const imdbMatch = Boolean(work.imdbId && target.imdbId && work.imdbId === target.imdbId);
    return tmdbMatch || imdbMatch;
  }

  if (target.kind === 'tv_season') {
    const seriesMatch = Boolean(
      work.seriesTmdbId &&
        target.seriesTmdbId &&
        work.seriesTmdbId === target.seriesTmdbId &&
        work.seasonNumber != null &&
        work.seasonNumber === target.seasonNumber,
    );
    const seasonIdMatch = Boolean(work.tmdbId && target.tmdbId && work.tmdbId === target.tmdbId);
    return seriesMatch || seasonIdMatch;
  }

  const episodeNumbersMatch = Boolean(
    work.seriesTmdbId &&
      target.seriesTmdbId &&
      work.seriesTmdbId === target.seriesTmdbId &&
      work.seasonNumber != null &&
      work.seasonNumber === target.seasonNumber &&
      work.episodeNumber != null &&
      work.episodeNumber === target.episodeNumber,
  );
  const episodeIdMatch = Boolean(work.tmdbId && target.tmdbId && work.tmdbId === target.tmdbId);
  return episodeNumbersMatch || episodeIdMatch;
}

function isCompleteShow(show: WatchedShow): boolean {
  // No episode history means the summary file still says the show was watched.
  if (show.episodes.length === 0) return true;
  if (show.airedEpisodes == null || show.airedEpisodes <= 0) return true;
  return show.episodes.length >= show.airedEpisodes;
}

function episodeKey(seasonNumber: number, episodeNumber: number): string {
  return `${seasonNumber}:${episodeNumber}`;
}

function countEpisodes(value: unknown): number {
  if (!Array.isArray(value)) return 0;
  let count = 0;
  for (const entry of value) {
    const record = asRecord(entry);
    if (record && asInt(record.seasonNumber) != null && asInt(record.episodeNumber) != null) count += 1;
  }
  return count;
}

interface EpisodeUnion {
  merged: Record<string, unknown>[];
  added: number;
  beforeCount: number;
  afterCount: number;
}

/**
 * Union of existing watchedEpisodes and episodes watched according to Trakt.
 * Existing entries (and their tmdbId) win; existing episodes are never removed,
 * even when the Trakt export is older than what is already in the PDS.
 */
export function mergeWatchedEpisodes(existingValue: unknown, incoming: WatchedEpisode[]): EpisodeUnion {
  const existing = Array.isArray(existingValue) ? existingValue : [];
  const byKey = new Map<string, Record<string, unknown>>();
  const passthrough: Record<string, unknown>[] = [];

  for (const entry of existing) {
    const record = asRecord(entry);
    if (!record) continue;
    const season = asInt(record.seasonNumber);
    const episode = asInt(record.episodeNumber);
    if (season == null || episode == null) {
      passthrough.push(record);
      continue;
    }
    byKey.set(episodeKey(season, episode), record);
  }
  const beforeCount = byKey.size;

  for (const entry of incoming) {
    const key = episodeKey(entry.seasonNumber, entry.episodeNumber);
    if (byKey.has(key)) continue;
    byKey.set(key, {
      seasonNumber: entry.seasonNumber,
      episodeNumber: entry.episodeNumber,
      ...(entry.tmdbId ? { tmdbId: entry.tmdbId } : {}),
    });
  }

  const sorted = [...byKey.entries()]
    .sort(([a], [b]) => {
      const [as, ae] = a.split(':').map(Number);
      const [bs, be] = b.split(':').map(Number);
      return (as ?? 0) - (bs ?? 0) || (ae ?? 0) - (be ?? 0);
    })
    .map(([, entry]) => entry);

  const merged = [...sorted, ...passthrough];
  return { merged, added: merged.length - passthrough.length - beforeCount, beforeCount, afterCount: sorted.length };
}

function cloneRecord(value: Record<string, unknown>): Record<string, unknown> {
  return { ...value };
}

function listRecordForNewItem(
  listUri: string,
  listType: string,
  target: WorkTarget,
  addedAt: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    $type: POPFEED.listItem,
    listUri,
    listType,
    creativeWorkType: target.kind,
    identifiers: target.identifiers,
    title: target.title,
    addedAt,
    ...extra,
  };
}

function newShowEpisodes(show: WatchedShow): Record<string, unknown>[] {
  return show.episodes.map((entry) => ({
    seasonNumber: entry.seasonNumber,
    episodeNumber: entry.episodeNumber,
    ...(entry.tmdbId ? { tmdbId: entry.tmdbId } : {}),
  }));
}

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function dateOnly(iso: string): string {
  return iso.slice(0, 10);
}

function graphemeLength(text: string): number {
  try {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    let count = 0;
    for (const _ of segmenter.segment(text)) count += 1;
    return count;
  } catch {
    return Array.from(text).length;
  }
}

/** Popfeed's public note lexicon caps text at 300 graphemes and 3,000 characters. */
const NOTE_MAX_CHARS = 3000;
const NOTE_MAX_GRAPHEMES = 300;

export function buildImportPlan(exported: NormalizedExport, existing: ExistingState, options: PlanOptions): ImportPlan {
  const did = options.did;
  const nowParsed = options.now ? new Date(options.now) : new Date();
  const nowIso = Number.isNaN(nowParsed.getTime()) ? new Date().toISOString() : nowParsed.toISOString();
  const nextRkey = options.nextRkey ?? createTidGenerator(Date.now());

  const atUri = (collection: PopfeedCollection, rkey: string) => `at://${did}/${collection}/${rkey}`;
  const rkeyFromUri = (uri: string) => uri.split('/').pop() ?? '';

  // Reconcile existing lists by Popfeed's listType slug, falling back to exact name.
  const existingLists = existing.lists
    .map((rec) => ({
      rec,
      name: asString(asRecord(rec.value)?.name),
      listType: asString(asRecord(rec.value)?.listType),
    }))
    .filter((entry) => entry.rec.uri);

  function findExistingList(def: ListDef): RepoRecord | undefined {
    if (def.key !== 'favorites') {
      const byType = existingLists.find((entry) => entry.listType === def.listType);
      if (byType) return byType.rec;
    }
    const byName = existingLists.find(
      (entry) =>
        entry.name?.toLowerCase() === def.name.toLowerCase() &&
        (def.key !== 'favorites' || !entry.listType || entry.listType === 'default' || entry.listType === 'favorites'),
    );
    return byName?.rec;
  }

  const existingResolved = new Map<ListKey, ResolvedList>();
  for (const key of ALL_LIST_KEYS) {
    const def = LIST_DEFS[key];
    const rec = findExistingList(def);
    if (rec) existingResolved.set(key, { key, def, uri: rec.uri, isNew: false, existing: rec });
  }

  const existingReviews = existing.reviews
    .map((rec) => ({ rec, work: parseWork(rec.value) }))
    .filter((entry): entry is { rec: RepoRecord; work: ParsedWork } => entry.work != null);
  const existingLogs = existing.logs
    .map((rec) => ({ rec, work: parseWork(rec.value) }))
    .filter((entry): entry is { rec: RepoRecord; work: ParsedWork } => entry.work != null);
  const existingNotes: ExistingTextRecord[] = existing.notes
    .map((rec) => {
      const work = parseWork(rec.value);
      const text = asString(asRecord(rec.value)?.text) ?? '';
      return work ? { rec, work, text } : null;
    })
    .filter((entry): entry is ExistingTextRecord => entry != null);

  const resolved = new Map<ListKey, ResolvedList>();
  const listCreates: PlannedAction[] = [];

  function ensureList(key: ListKey): ResolvedList {
    const cached = resolved.get(key);
    if (cached) return cached;
    const existingList = existingResolved.get(key);
    if (existingList) {
      resolved.set(key, existingList);
      return existingList;
    }
    const def = LIST_DEFS[key];
    const rkey = nextRkey();
    const uri = atUri(POPFEED.list, rkey);
    const record: Record<string, unknown> = {
      $type: POPFEED.list,
      name: def.name,
      description: def.description,
      listType: def.listType,
      ordered: false,
      tags: [],
      createdAt: nowIso,
    };
    listCreates.push({
      id: `createList:${rkey}`,
      kind: 'createList',
      collection: POPFEED.list,
      rkey,
      uri,
      group: 'New lists',
      title: def.name,
      summary: `Create list "${def.name}"`,
      record,
    });
    const entry: ResolvedList = { key, def, uri, isNew: true };
    resolved.set(key, entry);
    return entry;
  }

  // Index existing list items by the list they belong to. listUri, not the
  // item's optional listType field, is authoritative (older items lack it).
  const listKeyByUri = new Map<string, ListKey>();
  for (const [key, entry] of existingResolved) listKeyByUri.set(entry.uri, key);

  const itemsByList = new Map<ListKey, ExistingItem[]>();
  for (const rec of existing.items) {
    const value = asRecord(rec.value);
    if (!value) continue;
    const listUri = asString(value.listUri);
    const listKey = listUri ? listKeyByUri.get(listUri) : undefined;
    if (!listKey) continue;
    const work = parseWork(value);
    if (!work) continue;
    const list = itemsByList.get(listKey) ?? [];
    list.push({ rec, listKey, work });
    itemsByList.set(listKey, list);
  }

  function findItem(listKeys: ListKey[], target: WorkTarget): ExistingItem | undefined {
    for (const key of listKeys) {
      const found = (itemsByList.get(key) ?? []).find((item) => matchesWork(item.work, target));
      if (found) return found;
    }
    return undefined;
  }

  function existingListName(item: ExistingItem): string {
    return LIST_DEFS[item.listKey]?.name ?? item.listKey;
  }

  const creates: PlannedAction[] = [];
  const updates: PlannedAction[] = [];
  const skipped: SkippedItem[] = [];

  function createAction(
    kind: CreateActionKind,
    collection: PopfeedCollection,
    rkey: string,
    group: string,
    title: string,
    record: Record<string, unknown>,
    summary: string,
    details?: string,
  ): PlannedAction {
    return {
      id: `${kind}:${rkey}`,
      kind,
      collection,
      rkey,
      uri: atUri(collection, rkey),
      group,
      title,
      summary,
      ...(details ? { details } : {}),
      record,
    };
  }

  function addCreatedItem(
    list: ResolvedList,
    target: WorkTarget,
    record: Record<string, unknown>,
    details?: string,
  ): void {
    const rkey = nextRkey();
    creates.push(
      createAction(
        'createListItem',
        POPFEED.listItem,
        rkey,
        list.def.name,
        target.title,
        record,
        'New list item',
        details,
      ),
    );
  }

  function updateFromExisting(
    existingItem: ExistingItem,
    record: Record<string, unknown>,
    summary: string,
    added: { addedEpisodes?: number; beforeEpisodeCount?: number; afterEpisodeCount?: number; movedFrom?: string; movedTo?: string },
  ): void {
    const collection = POPFEED.listItem;
    updates.push({
      id: `update:${existingItem.rec.uri}`,
      kind: 'updateListItem',
      collection,
      rkey: rkeyFromUri(existingItem.rec.uri),
      uri: existingItem.rec.uri,
      group: 'Updates & moves',
      title: asString(existingItem.rec.value.title) ?? 'List item',
      summary,
      record,
      before: cloneRecord(existingItem.rec.value),
      originalCid: existingItem.rec.cid,
      ...added,
    });
  }

  // 0. Backfilled show logs. Popfeed treats a show as experienced when it has
  // a show-level log or review, even if the item sits in Currently Watching
  // Shows. Historical logs record the last watch date without emitting new
  // feed activity. Shows already covered by an existing log/review, or by a
  // review created from a Trakt rating, do not need one.
  const plannedShowReviewIdentities = new Set<string>();
  for (const rating of exported.ratings) {
    if (rating.target.kind !== 'tv_show') continue;
    if (existingReviews.some((entry) => matchesWork(entry.work, rating.target))) continue;
    plannedShowReviewIdentities.add(rating.target.identity);
  }

  const logCreates: PlannedAction[] = [];
  const showLogByWork = new Map<string, PlannedAction>();
  for (const show of exported.watchedShows) {
    const target = show.target;
    const hasExistingLog = existingLogs.some((entry) => matchesWork(entry.work, target));
    const hasExistingReview = existingReviews.some((entry) => matchesWork(entry.work, target));
    const hasPlannedReview = plannedShowReviewIdentities.has(target.identity);
    if (hasExistingLog || hasExistingReview || hasPlannedReview) continue;
    const experiencedOn = dateOnly(show.lastWatchedAt ?? show.firstWatchedAt ?? nowIso);
    const rkey = nextRkey();
    const record: Record<string, unknown> = {
      $type: POPFEED.log,
      creativeWorkType: 'tv_show',
      identifiers: target.identifiers,
      title: target.title,
      createdAt: nowIso,
      experiencedOn,
      // Tell Popfeed this is backfilled history, not a new activity event.
      historical: true,
      isRevisit: false,
    };
    const action = createAction(
      'createLog',
      POPFEED.log,
      rkey,
      'Watched logs',
      target.title,
      record,
      'Backfilled show log',
      `Watched ${experiencedOn}`,
    );
    logCreates.push(action);
    showLogByWork.set(target.identity, action);
  }

  // 1. Watched movies.
  for (const movie of exported.watchedMovies) {
    const target = movie.target;
    const hit = findItem(['watched_movies'], target);
    if (hit) {
      skipped.push({ group: LIST_DEFS.watched_movies.name, title: target.title, kind: 'item', reason: `Already in ${existingListName(hit)}` });
      continue;
    }
    const listed = findItem(['movie_watchlist'], target);
    const watchedAt = movie.watchedAt ?? movie.lastUpdatedAt;
    if (listed) {
      const list = ensureList('watched_movies');
      const record = cloneRecord(listed.rec.value);
      record.listUri = list.uri;
      record.listType = list.def.listType;
      if (!record.completedAt && watchedAt) record.completedAt = watchedAt;
      updateFromExisting(listed, record, `Move from Movie Watchlist to Watched Movies`, {
        movedFrom: LIST_DEFS.movie_watchlist.name,
        movedTo: LIST_DEFS.watched_movies.name,
      });
      continue;
    }
    const list = ensureList('watched_movies');
    const addedAt = watchedAt ?? nowIso;
    const record = listRecordForNewItem(list.uri, list.def.listType, target, addedAt, watchedAt ? { completedAt: watchedAt } : {});
    addCreatedItem(list, target, record);
  }

  // 2. Watched shows. New shows are split between Watched Shows and Currently
  // Watching Shows using the aired episode count; existing items never move.
  for (const show of exported.watchedShows) {
    const target = show.target;
    const plannedLog = showLogByWork.get(target.identity);
    const complete = isCompleteShow(show);
    const targetKey: ListKey = complete ? 'watched_tv_shows' : 'currently_watching_tv_shows';

    const watchedHit = findItem(WATCHED_SHOW_KEYS, target);
    if (watchedHit) {
      const union = mergeWatchedEpisodes(watchedHit.rec.value.watchedEpisodes, show.episodes);
      if (union.added > 0) {
        const listName = existingListName(watchedHit);
        const record = cloneRecord(watchedHit.rec.value);
        record.watchedEpisodes = union.merged;
        if (plannedLog && !record.sourceLogUri) record.sourceLogUri = plannedLog.uri;
        updateFromExisting(
          watchedHit,
          record,
          `Add ${plural(union.added, 'episode')} to ${listName}`,
          {
            addedEpisodes: union.added,
            beforeEpisodeCount: union.beforeCount,
            afterEpisodeCount: union.afterCount,
          },
        );
      } else {
        skipped.push({
          group: existingListName(watchedHit),
          title: asString(watchedHit.rec.value.title) ?? target.title,
          kind: 'item',
          reason: `Already in ${existingListName(watchedHit)}`,
        });
      }
      continue;
    }

    const watchlistHit = findItem(['tv_show_watchlist'], target);
    if (watchlistHit) {
      const list = ensureList(targetKey);
      const union = mergeWatchedEpisodes(watchlistHit.rec.value.watchedEpisodes, show.episodes);
      const record = cloneRecord(watchlistHit.rec.value);
      record.listUri = list.uri;
      record.listType = list.def.listType;
      record.watchedEpisodes = union.merged;
      if (plannedLog && !record.sourceLogUri) record.sourceLogUri = plannedLog.uri;
      if (complete && !record.completedAt && show.lastWatchedAt) record.completedAt = show.lastWatchedAt;
      const episodeText = union.added > 0 ? ` and add ${plural(union.added, 'episode')}` : '';
      updateFromExisting(watchlistHit, record, `Move from Show Watchlist to ${list.def.name}${episodeText}`, {
        ...(union.added > 0
          ? { addedEpisodes: union.added, beforeEpisodeCount: union.beforeCount, afterEpisodeCount: union.afterCount }
          : {}),
        movedFrom: LIST_DEFS.tv_show_watchlist.name,
        movedTo: list.def.name,
      });
      continue;
    }

    const list = ensureList(targetKey);
    const addedAt = show.firstWatchedAt ?? show.lastWatchedAt ?? nowIso;
    const extra: Record<string, unknown> = {
      ...(show.firstWatchedAt ? { startedAt: show.firstWatchedAt } : {}),
      watchedEpisodes: newShowEpisodes(show),
      ...(plannedLog ? { sourceLogUri: plannedLog.uri } : {}),
      ...(complete && show.lastWatchedAt ? { completedAt: show.lastWatchedAt } : {}),
    };
    const record = listRecordForNewItem(list.uri, list.def.listType, target, addedAt, extra);
    const details =
      !complete && show.airedEpisodes
        ? `${show.episodes.length} of ${show.airedEpisodes} aired episodes`
        : `${plural(show.episodes.length, 'episode')} watched`;
    addCreatedItem(list, target, record, details);
  }

  // 3. Watchlists. Work that is watched in this export is already handled by
  // the watched loops above (created there, or moved out of a watchlist), so its
  // watchlist rows are not processed again. A show or movie already in the
  // library is not added to a watchlist even if Trakt still lists it there.
  const incomingWatchedMovies = new Set(exported.watchedMovies.map((entry) => entry.target.identity));
  const incomingWatchedShows = new Set(exported.watchedShows.map((entry) => entry.target.identity));

  for (const entry of exported.watchlist) {
    const target = entry.target;
    if (target.kind !== 'movie' && target.kind !== 'tv_show') continue;
    const incomingWatched = target.kind === 'movie' ? incomingWatchedMovies : incomingWatchedShows;
    if (incomingWatched.has(target.identity)) continue;
    const listKey: ListKey = target.kind === 'movie' ? 'movie_watchlist' : 'tv_show_watchlist';
    const listDef = LIST_DEFS[listKey];

    const inWatchlist = findItem([listKey], target);
    if (inWatchlist) {
      skipped.push({ group: listDef.name, title: target.title, kind: 'item', reason: `Already in ${existingListName(inWatchlist)}` });
      continue;
    }
    const libraryKeys: ListKey[] = target.kind === 'movie' ? ['watched_movies'] : WATCHED_SHOW_KEYS;
    const inLibrary = findItem(libraryKeys, target);
    if (inLibrary) {
      skipped.push({ group: listDef.name, title: target.title, kind: 'item', reason: `Already in ${existingListName(inLibrary)}` });
      continue;
    }
    const list = ensureList(listKey);
    const record = listRecordForNewItem(list.uri, list.def.listType, target, entry.listedAt ?? nowIso);
    addCreatedItem(list, target, record);
  }

  // 4. Favorites become an ordinary custom list.
  for (const entry of exported.favorites) {
    const target = entry.target;
    if (target.kind !== 'movie' && target.kind !== 'tv_show') continue;
    const favoritesDef = LIST_DEFS.favorites;
    const inFavorites = findItem(['favorites'], target);
    if (inFavorites) {
      skipped.push({ group: favoritesDef.name, title: target.title, kind: 'item', reason: `Already in ${favoritesDef.name}` });
      continue;
    }
    const list = ensureList('favorites');
    const record = listRecordForNewItem(list.uri, list.def.listType, target, entry.listedAt ?? nowIso);
    addCreatedItem(list, target, record);
  }

  // 5. Reviews and notes share target identity. Existing reviews are never
  // overwritten; comments on a rated work become the review text.
  const commentsByTarget = new Map<string, CommentEntry[]>();
  for (const comment of exported.comments) {
    const group = commentsByTarget.get(comment.target.identity) ?? [];
    group.push(comment);
    commentsByTarget.set(comment.target.identity, group);
  }

  const consumedComments = new Set<CommentEntry>();
  const reviewCreates: PlannedAction[] = [];

  const isExistingNote = (target: WorkTarget, text: string): boolean =>
    existingNotes.some((note) => matchesWork(note.work, target) && note.text.trim() === text.trim());

  for (const rating of exported.ratings) {
    const target = rating.target;
    // Comments already stored as notes are left alone and do not get copied
    // into a newly created review for the same work.
    const comments = (commentsByTarget.get(target.identity) ?? []).filter(
      (comment) => !isExistingNote(target, comment.text),
    );
    const exists = existingReviews.find((entry) => matchesWork(entry.work, target));
    if (exists) {
      skipped.push({
        group: 'Reviews & ratings',
        title: target.title,
        kind: 'review',
        reason: 'A review for this already exists',
      });
      continue;
    }
    for (const comment of comments) consumedComments.add(comment);
    const text = comments.map((comment) => comment.text).join('\n\n');
    const rkey = nextRkey();
    const record: Record<string, unknown> = {
      $type: POPFEED.review,
      identifiers: target.identifiers,
      creativeWorkType: target.kind,
      title: target.title,
      rating: rating.rating,
      createdAt: rating.ratedAt ?? nowIso,
      text,
      facets: [],
      tags: [],
      containsSpoilers: comments.some((comment) => comment.spoiler),
    };
    reviewCreates.push(
      createAction(
        'createReview',
        POPFEED.review,
        rkey,
        'Reviews & ratings',
        target.title,
        record,
        `Rating ${rating.rating}/10${text ? ' with review text' : ''}`,
      ),
    );
  }

  const noteCreates: PlannedAction[] = [];
  const seenNoteKeys = new Set(
    existingNotes.map((note) => `${note.work.kind ?? ''}\u0000${noteIdentifiersKey(note.work)}\u0000${note.text.trim()}`),
  );

  for (const comment of exported.comments) {
    if (consumedComments.has(comment)) continue;
    const target = comment.target;
    const alreadyExists = isExistingNote(target, comment.text);
    const dedupeKey = `${target.kind}\u0000${noteIdentifiersKey({ kind: target.kind, identifiers: target.identifiers })}\u0000${comment.text.trim()}`;
    if (alreadyExists || seenNoteKeys.has(dedupeKey)) {
      skipped.push({ group: 'Notes & comments', title: target.title, kind: 'note', reason: 'This note already exists' });
      continue;
    }
    if (comment.text.length > NOTE_MAX_CHARS || graphemeLength(comment.text) > NOTE_MAX_GRAPHEMES) {
      skipped.push({
        group: 'Notes & comments',
        title: target.title,
        kind: 'note',
        reason: 'Comment is longer than Popfeed notes allow (300 characters)',
      });
      continue;
    }
    seenNoteKeys.add(dedupeKey);
    const rkey = nextRkey();
    const record: Record<string, unknown> = {
      $type: POPFEED.note,
      identifiers: target.identifiers,
      creativeWorkType: target.kind,
      title: target.title,
      text: comment.text,
      createdAt: comment.createdAt ?? nowIso,
      facets: [],
      tags: [],
      containsSpoilers: comment.spoiler,
    };
    noteCreates.push(
      createAction('createNote', POPFEED.note, rkey, 'Notes & comments', target.title, record, 'New note'),
    );
  }

  const actions = [...listCreates, ...logCreates, ...creates, ...updates, ...reviewCreates, ...noteCreates];

  const createsByKind: Record<CreateActionKind, number> = {
    createList: 0,
    createListItem: 0,
    createLog: 0,
    createReview: 0,
    createNote: 0,
  };
  let updateCount = 0;
  let addedEpisodes = 0;
  for (const action of actions) {
    if (action.kind === 'updateListItem') {
      updateCount += 1;
      addedEpisodes += action.addedEpisodes ?? 0;
    } else {
      createsByKind[action.kind] += 1;
    }
  }

  const stats: PlanStats = {
    creates: actions.length - updateCount,
    updates: updateCount,
    skipped: skipped.length,
    createsByKind,
    addedEpisodes,
  };

  return {
    did,
    ...(options.handle ? { handle: options.handle } : {}),
    createdAt: nowIso,
    exportProfile: exported.profile,
    actions,
    skipped,
    excluded: exported.excluded as ExcludedGroup[],
    warnings: exported.warnings,
    stats,
  };
}

/** Identity key for the exact target identifiers stored on a note. */
function noteIdentifiersKey(work: ParsedWork): string {
  const ids = work.identifiers;
  return JSON.stringify([
    work.kind ?? '',
    ids.tmdbId ?? '',
    ids.imdbId ?? '',
    ids.tmdbTvSeriesId ?? '',
    ids.seasonNumber ?? '',
    ids.episodeNumber ?? '',
  ]);
}
