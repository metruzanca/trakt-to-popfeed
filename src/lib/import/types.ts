import type { PopfeedCollection } from '../atproto/config';
import type { ExcludedGroup, Identifiers, MediaKind } from '../trakt/types';

export interface RepoRecord<T = Record<string, unknown>> {
  uri: string;
  cid: string;
  value: T;
}

/** Snapshot of the user's Popfeed records that the planner reconciles against. */
export interface ExistingState {
  lists: RepoRecord[];
  items: RepoRecord[];
  logs: RepoRecord[];
  reviews: RepoRecord[];
  notes: RepoRecord[];
}

export type CreateActionKind = 'createList' | 'createListItem' | 'createLog' | 'createReview' | 'createNote';
export type ActionKind = CreateActionKind | 'updateListItem';

export interface PlannedAction {
  id: string;
  kind: ActionKind;
  collection: PopfeedCollection;
  /** Record key; for updates this is the existing record's key. */
  rkey: string;
  /** Final AT URI (computed for creates, already known for updates). */
  uri: string;
  /** UI grouping, e.g. "Watched Movies", "Updates & moves", "Reviews & ratings". */
  group: string;
  title: string;
  summary: string;
  details?: string;
  record: Record<string, unknown>;
  /** For update actions: the existing record before the change and its CID. */
  before?: Record<string, unknown>;
  originalCid?: string;
  addedEpisodes?: number;
  movedFrom?: string;
  movedTo?: string;
  beforeEpisodeCount?: number;
  afterEpisodeCount?: number;
}

export interface SkippedItem {
  group: string;
  title: string;
  kind: 'item' | 'review' | 'note';
  reason: string;
}

export interface PlanStats {
  creates: number;
  updates: number;
  skipped: number;
  createsByKind: Record<CreateActionKind, number>;
  addedEpisodes: number;
}

export interface ImportPlan {
  did: string;
  handle?: string;
  createdAt: string;
  exportProfile: { username?: string; name?: string } | null;
  actions: PlannedAction[];
  skipped: SkippedItem[];
  excluded: ExcludedGroup[];
  warnings: string[];
  stats: PlanStats;
}

/** Parsed target fields from an existing Popfeed record. */
export interface ParsedWork {
  kind?: MediaKind;
  identifiers: Identifiers;
  tmdbId?: string;
  imdbId?: string;
  seriesTmdbId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
}

export type ActionStatus = 'planned' | 'created' | 'updated' | 'failed' | 'blocked';

export interface ActionState {
  status: ActionStatus;
  error?: string;
}

export interface CreateWrite {
  actionId: string;
  collection: string;
  rkey: string;
  value: Record<string, unknown>;
}

export interface UpdateWrite {
  actionId: string;
  collection: string;
  rkey: string;
  value: Record<string, unknown>;
  swapRecord: string;
}

/** Transport used by the executor. The browser implementation calls the user's PDS. */
export interface ImportApi {
  createBatch(writes: CreateWrite[]): Promise<void>;
  update(write: UpdateWrite): Promise<void>;
}
