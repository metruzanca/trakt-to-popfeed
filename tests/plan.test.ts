import { describe, expect, test } from 'vitest';

import { POPFEED } from '../src/lib/atproto/config';
import { buildImportPlan, LIST_DEFS, mergeWatchedEpisodes } from '../src/lib/import/plan';
import type { ExistingState, PlannedAction, RepoRecord } from '../src/lib/import/types';
import { normalizeTrakt } from '../src/lib/trakt/normalize';
import { readTraktZip } from '../src/lib/trakt/readZip';
import type { NormalizedExport, WorkTarget } from '../src/lib/trakt/types';
import { makeExport, makeZip } from './helpers';

const DID = 'did:plc:testuser';

function counterRkeys() {
  let n = 0;
  return () => `rk${String(++n).padStart(4, '0')}`;
}

function rec(collection: string, rkey: string, value: Record<string, unknown>): RepoRecord {
  return { uri: `at://${DID}/${collection}/${rkey}`, cid: `cid-${rkey}`, value };
}

function emptyState(): ExistingState {
  return { lists: [], items: [], reviews: [], notes: [] };
}

function planFor(exported: NormalizedExport, state: ExistingState) {
  return buildImportPlan(exported, state, {
    did: DID,
    now: '2025-01-01T00:00:00.000Z',
    nextRkey: counterRkeys(),
  });
}

function freshExport(): NormalizedExport {
  return normalizeTrakt(readTraktZip(makeZip(makeExport())));
}

function target(kind: WorkTarget['kind'], tmdbId: string, extra: Partial<WorkTarget> = {}): WorkTarget {
  const identifiers = { tmdbId };
  return {
    kind,
    identifiers,
    title: `Work ${tmdbId}`,
    identity: `${kind}:tmdb:${tmdbId}`,
    tmdbId,
    ...extra,
  };
}

function emptyExport(partial: Partial<NormalizedExport> = {}): NormalizedExport {
  return {
    profile: null,
    watchedMovies: [],
    watchedShows: [],
    watchlist: [],
    favorites: [],
    ratings: [],
    comments: [],
    excluded: [],
    warnings: [],
    sourceFiles: [],
    ...partial,
  };
}

describe('buildImportPlan on a fresh account', () => {
  const exported = freshExport();
  const plan = planFor(exported, emptyState());

  test('creates only the lists it needs and puts shows in the right list', () => {
    const lists = plan.actions.filter((action) => action.kind === 'createList');
    expect(lists.map((action) => action.title)).toEqual([
      'Watched Movies',
      'Watched Shows',
      'Currently Watching Shows',
      'Movie Watchlist',
      'Show Watchlist',
      'Favorites',
    ]);
    expect(lists.find((action) => action.title === 'Favorites')!.record).toMatchObject({
      name: 'Favorites',
      listType: 'default',
      ordered: false,
    });

    const showItems = plan.actions.filter(
      (action) => action.kind === 'createListItem' && action.record.creativeWorkType === 'tv_show' && action.group !== 'Favorites' && !action.group.includes('Watchlist'),
    );
    expect(showItems.map((action) => [action.title, action.group])).toEqual([
      ['Alpha Show', 'Watched Shows'],
      ['Beta Show', 'Currently Watching Shows'],
      ['Gamma Show', 'Watched Shows'],
    ]);

    const beta = showItems.find((action) => action.title === 'Beta Show')!;
    expect(beta.record).toMatchObject({
      $type: POPFEED.listItem,
      listType: 'currently_watching_tv_shows',
      creativeWorkType: 'tv_show',
      identifiers: { tmdbId: '200', imdbId: 'tt200' },
      addedAt: '2024-05-20T08:00:00.000Z',
      startedAt: '2024-05-20T08:00:00.000Z',
      watchedEpisodes: [
        { seasonNumber: 1, episodeNumber: 1, tmdbId: '2001' },
        { seasonNumber: 1, episodeNumber: 2, tmdbId: '2002' },
      ],
    });
    expect(beta.record.completedAt).toBeUndefined();
    expect(beta.details).toBe('2 of 4 aired episodes');

    const alpha = showItems.find((action) => action.title === 'Alpha Show')!;
    expect(alpha.record).toMatchObject({
      listType: 'watched_tv_shows',
      addedAt: '2024-06-01T10:00:00.000Z',
      completedAt: '2024-06-10T12:00:00.000Z',
    });
  });

  test('creates all lists, list items, reviews, and notes', () => {
    expect(plan.stats).toEqual({
      creates: 20,
      updates: 0,
      skipped: 0,
      createsByKind: { createList: 6, createListItem: 9, createReview: 4, createNote: 1 },
      addedEpisodes: 0,
    });
    expect(plan.actions.every((action) => action.uri.startsWith(`at://${DID}/`))).toBe(true);
    expect(plan.actions.every((action) => action.kind !== 'updateListItem')).toBe(true);
    expect(plan.actions.some((action) => String(action.record.$type).endsWith('.log'))).toBe(false);
  });

  test('puts comments into the rated review or a separate note', () => {
    const reviews = plan.actions.filter((action) => action.kind === 'createReview');
    expect(reviews.map((action) => action.title)).toEqual([
      'Beta Show',
      'Beta Show - S1E2 - Two',
      'Beta Show - Season 2',
      'First Movie',
    ]);
    const betaReview = reviews.find((action) => action.title === 'Beta Show')!;
    expect(betaReview.record).toMatchObject({
      $type: POPFEED.review,
      creativeWorkType: 'tv_show',
      rating: 8,
      text: 'A show comment.',
      containsSpoilers: false,
      identifiers: { tmdbId: '200', imdbId: 'tt200' },
      createdAt: '2024-06-11T00:00:00.000Z',
    });
    const movieReview = reviews.find((action) => action.title === 'First Movie')!;
    expect(movieReview.record.text).toBe('');

    const notes = plan.actions.filter((action) => action.kind === 'createNote');
    expect(notes).toHaveLength(1);
    expect(notes[0]!.title).toBe('Second Movie');
    expect(notes[0]!.record).toMatchObject({
      $type: POPFEED.note,
      creativeWorkType: 'movie',
      text: 'A movie comment.',
      containsSpoilers: true,
      identifiers: { tmdbId: '2' },
    });
  });
});

describe('merging watched episodes', () => {
  test('keeps existing episodes and tmdbIds, appends missing ones, and sorts', () => {
    const union = mergeWatchedEpisodes(
      [
        { seasonNumber: 1, episodeNumber: 2, tmdbId: 'keep-me' },
        { seasonNumber: 1, episodeNumber: 1, tmdbId: 'one' },
      ],
      [
        { seasonNumber: 1, episodeNumber: 1, tmdbId: 'other' },
        { seasonNumber: 1, episodeNumber: 3, tmdbId: 'three' },
      ],
    );
    expect(union).toEqual({
      merged: [
        { seasonNumber: 1, episodeNumber: 1, tmdbId: 'one' },
        { seasonNumber: 1, episodeNumber: 2, tmdbId: 'keep-me' },
        { seasonNumber: 1, episodeNumber: 3, tmdbId: 'three' },
      ],
      added: 1,
      beforeCount: 2,
      afterCount: 3,
    });
  });

  test('never removes episodes when the export is behind the PDS', () => {
    const union = mergeWatchedEpisodes(
      [
        { seasonNumber: 1, episodeNumber: 1, tmdbId: 'a' },
        { seasonNumber: 1, episodeNumber: 2, tmdbId: 'b' },
      ],
      [{ seasonNumber: 1, episodeNumber: 1, tmdbId: 'a' }],
    );
    expect(union.added).toBe(0);
    expect(union.merged).toHaveLength(2);
  });
});

describe('buildImportPlan against an existing Popfeed library', () => {
  const showIds = (tmdb: string, imdb = '') => ({ tmdbId: tmdb, ...(imdb ? { imdbId: imdb } : {}) });

  const exported = emptyExport({
    watchedMovies: [
      { target: target('movie', '1', { title: 'Already Watched', imdbId: 'tt1', identifiers: { tmdbId: '1', imdbId: 'tt1' } }), watchedAt: '2024-01-01T00:00:00.000Z', plays: 1 },
      { target: target('movie', '2', { title: 'On Watchlist', identifiers: { tmdbId: '2' } }), watchedAt: '2024-02-01T00:00:00.000Z', plays: 1 },
      { target: target('movie', '3', { title: 'Brand New Movie', identifiers: { tmdbId: '3' } }), watchedAt: '2024-03-01T00:00:00.000Z', plays: 1 },
    ],
    watchedShows: [
      {
        target: target('tv_show', '10', { title: 'Episode Merge Show', identifiers: showIds('10') }),
        airedEpisodes: 5,
        episodes: [
          { seasonNumber: 1, episodeNumber: 1, tmdbId: 'a1' },
          { seasonNumber: 1, episodeNumber: 2, tmdbId: 'a2' },
          { seasonNumber: 1, episodeNumber: 3, tmdbId: 'a3' },
        ],
        firstWatchedAt: '2024-01-01T00:00:00.000Z',
        lastWatchedAt: '2024-01-03T00:00:00.000Z',
        plays: 3,
      },
      {
        target: target('tv_show', '20', { title: 'PDS Ahead Show', identifiers: showIds('20') }),
        airedEpisodes: 4,
        episodes: [{ seasonNumber: 1, episodeNumber: 1, tmdbId: 'b1' }],
        lastWatchedAt: '2024-01-01T00:00:00.000Z',
        plays: 1,
      },
      {
        target: target('tv_show', '30', { title: 'Watchlisted Show', identifiers: showIds('30') }),
        airedEpisodes: 4,
        episodes: [{ seasonNumber: 1, episodeNumber: 1, tmdbId: 'c1' }],
        lastWatchedAt: '2024-02-01T00:00:00.000Z',
        plays: 1,
      },
      {
        target: target('tv_show', '40', { title: 'New Complete Show', identifiers: showIds('40') }),
        airedEpisodes: 2,
        episodes: [{ seasonNumber: 1, episodeNumber: 1 }, { seasonNumber: 1, episodeNumber: 2 }],
        lastWatchedAt: '2024-04-02T00:00:00.000Z',
        plays: 2,
      },
      {
        target: target('tv_show', '50', { title: 'New Ongoing Show', identifiers: showIds('50') }),
        airedEpisodes: 3,
        episodes: [{ seasonNumber: 1, episodeNumber: 1 }],
        lastWatchedAt: '2024-04-03T00:00:00.000Z',
        plays: 1,
      },
      {
        target: target('tv_show', '60', { title: 'Empty Existing Show', identifiers: showIds('60') }),
        airedEpisodes: 2,
        episodes: [{ seasonNumber: 1, episodeNumber: 1, tmdbId: 'f1' }, { seasonNumber: 1, episodeNumber: 2, tmdbId: 'f2' }],
        lastWatchedAt: '2024-04-04T00:00:00.000Z',
        plays: 2,
      },
    ],
    watchlist: [
      { target: target('movie', '2', { title: 'On Watchlist', identifiers: { tmdbId: '2' } }), listedAt: '2024-02-02T00:00:00.000Z' },
      { target: target('movie', '3', { title: 'Brand New Movie', identifiers: { tmdbId: '3' } }), listedAt: '2024-02-03T00:00:00.000Z' },
      { target: target('movie', '70', { title: 'Brand New Watchlist Movie', identifiers: { tmdbId: '70' } }), listedAt: '2024-02-04T00:00:00.000Z' },
      { target: target('movie', '71', { title: 'Existing Watchlist Movie', identifiers: { tmdbId: '71' } }), listedAt: '2024-02-05T00:00:00.000Z' },
      { target: target('tv_show', '10', { title: 'Episode Merge Show', identifiers: showIds('10') }), listedAt: '2024-02-06T00:00:00.000Z' },
    ],
    favorites: [
      { target: target('tv_show', '20', { title: 'PDS Ahead Show', identifiers: showIds('20') }), listedAt: '2024-01-05T00:00:00.000Z' },
      { target: target('movie', '3', { title: 'Brand New Movie', identifiers: { tmdbId: '3' } }), listedAt: '2024-01-06T00:00:00.000Z' },
    ],
    ratings: [
      {
        target: target('tv_show', '10', { title: 'Episode Merge Show', identifiers: showIds('10') }),
        rating: 9,
        ratedAt: '2024-05-01T00:00:00.000Z',
      },
      {
        target: target('movie', '1', { title: 'Already Watched', identifiers: { tmdbId: '1', imdbId: 'tt1' } }),
        rating: 8,
        ratedAt: '2024-05-02T00:00:00.000Z',
      },
      {
        target: target('movie', '80', { title: 'Note Target', identifiers: { tmdbId: '80' } }),
        rating: 6,
        ratedAt: '2024-05-03T00:00:00.000Z',
      },
    ],
    comments: [
      {
        target: target('tv_show', '10', { title: 'Episode Merge Show', identifiers: showIds('10') }),
        text: 'Loved this show.',
        spoiler: false,
      },
      {
        target: target('movie', '1', { title: 'Already Watched', identifiers: { tmdbId: '1', imdbId: 'tt1' } }),
        text: 'Comment on an already reviewed movie.',
        spoiler: true,
      },
      {
        target: target('movie', '80', { title: 'Note Target', identifiers: { tmdbId: '80' } }),
        text: 'Already stored note.',
        spoiler: false,
      },
      {
        target: target('movie', '81', { title: 'Long Comment Movie', identifiers: { tmdbId: '81' } }),
        text: 'x'.repeat(301),
        spoiler: false,
      },
      {
        target: target('movie', '82', { title: 'Fresh Note Movie', identifiers: { tmdbId: '82' } }),
        text: 'A fresh note.',
        spoiler: true,
        createdAt: '2024-06-01T00:00:00.000Z',
      },
    ],
  });

  const listUris = {
    watched_movies: `at://${DID}/${POPFEED.list}/l_wm`,
    watched_tv_shows: `at://${DID}/${POPFEED.list}/l_ws`,
    currently_watching_tv_shows: `at://${DID}/${POPFEED.list}/l_cw`,
    movie_watchlist: `at://${DID}/${POPFEED.list}/l_mwl`,
    tv_show_watchlist: `at://${DID}/${POPFEED.list}/l_swl`,
    favorites: `at://${DID}/${POPFEED.list}/l_fav`,
  };

  const state: ExistingState = {
    lists: [
      rec(POPFEED.list, 'l_wm', { $type: POPFEED.list, name: 'Watched Movies', listType: 'watched_movies' }),
      rec(POPFEED.list, 'l_ws', { $type: POPFEED.list, name: 'Watched Shows', listType: 'watched_tv_shows' }),
      rec(POPFEED.list, 'l_cw', { $type: POPFEED.list, name: 'Currently Watching Shows', listType: 'currently_watching_tv_shows' }),
      rec(POPFEED.list, 'l_mwl', { $type: POPFEED.list, name: 'Movie Watchlist', listType: 'movie_watchlist' }),
      rec(POPFEED.list, 'l_swl', { $type: POPFEED.list, name: 'Show Watchlist', listType: 'tv_show_watchlist' }),
      rec(POPFEED.list, 'l_fav', { $type: POPFEED.list, name: 'Favorites', listType: 'default' }),
    ],
    items: [
      // Already watched movie, matched by IMDb even though TMDb would also match.
      rec(POPFEED.listItem, 'i1', {
        $type: POPFEED.listItem,
        listUri: listUris.watched_movies,
        listType: 'watched_movies',
        creativeWorkType: 'movie',
        identifiers: { tmdbId: '1', imdbId: 'tt1' },
        title: 'Already Watched',
        addedAt: '2024-01-01T00:00:00.000Z',
      }),
      // Movie on the watchlist that Trakt now says was watched.
      rec(POPFEED.listItem, 'i2', {
        $type: POPFEED.listItem,
        listUri: listUris.movie_watchlist,
        listType: 'movie_watchlist',
        creativeWorkType: 'movie',
        identifiers: { tmdbId: '2' },
        title: 'On Watchlist',
        addedAt: '2024-02-02T00:00:00.000Z',
      }),
      rec(POPFEED.listItem, 'i3', {
        $type: POPFEED.listItem,
        listUri: listUris.movie_watchlist,
        listType: 'movie_watchlist',
        creativeWorkType: 'movie',
        identifiers: { tmdbId: '71' },
        title: 'Existing Watchlist Movie',
        addedAt: '2024-02-05T00:00:00.000Z',
      }),
      // Existing show in Currently Watching Shows, missing episode 3. Note the
      // title carries an episode suffix and listType is absent.
      rec(POPFEED.listItem, 'i10', {
        $type: POPFEED.listItem,
        listUri: listUris.currently_watching_tv_shows,
        creativeWorkType: 'tv_show',
        identifiers: { tmdbId: '10' },
        title: 'Episode Merge Show - S1E2 - Something',
        addedAt: '2024-01-01T00:00:00.000Z',
        watchedEpisodes: [
          { seasonNumber: 1, episodeNumber: 1, tmdbId: 'a1' },
          { seasonNumber: 1, episodeNumber: 2, tmdbId: 'a2' },
        ],
      }),
      // Existing show where Popfeed is ahead of Trakt: episodes 2-4 must survive.
      rec(POPFEED.listItem, 'i20', {
        $type: POPFEED.listItem,
        listUri: listUris.watched_tv_shows,
        listType: 'watched_tv_shows',
        creativeWorkType: 'tv_show',
        identifiers: { tmdbId: '20' },
        title: 'PDS Ahead Show',
        addedAt: '2024-01-01T00:00:00.000Z',
        watchedEpisodes: [
          { seasonNumber: 1, episodeNumber: 1, tmdbId: 'b1' },
          { seasonNumber: 1, episodeNumber: 2, tmdbId: 'b2' },
          { seasonNumber: 1, episodeNumber: 3, tmdbId: 'b3' },
          { seasonNumber: 1, episodeNumber: 4, tmdbId: 'b4' },
        ],
      }),
      rec(POPFEED.listItem, 'i30', {
        $type: POPFEED.listItem,
        listUri: listUris.tv_show_watchlist,
        listType: 'tv_show_watchlist',
        creativeWorkType: 'tv_show',
        identifiers: { tmdbId: '30' },
        title: 'Watchlisted Show',
        addedAt: '2024-01-15T00:00:00.000Z',
        watchedEpisodes: null,
      }),
      // Existing show with an empty watchedEpisodes array (legacy row).
      rec(POPFEED.listItem, 'i60', {
        $type: POPFEED.listItem,
        listUri: listUris.watched_tv_shows,
        listType: 'watched_tv_shows',
        creativeWorkType: 'tv_show',
        identifiers: { tmdbId: '60' },
        title: 'Empty Existing Show',
        addedAt: '2024-01-01T00:00:00.000Z',
        watchedEpisodes: [],
      }),
      rec(POPFEED.listItem, 'i21', {
        $type: POPFEED.listItem,
        listUri: listUris.favorites,
        listType: 'default',
        creativeWorkType: 'tv_show',
        identifiers: { tmdbId: '20' },
        title: 'PDS Ahead Show',
        addedAt: '2024-01-05T00:00:00.000Z',
      }),
    ],
    reviews: [
      rec(POPFEED.review, 'r1', {
        $type: POPFEED.review,
        creativeWorkType: 'movie',
        identifiers: { tmdbId: '1', imdbId: 'tt1' },
        title: 'Already Watched',
        rating: 7,
        text: '',
        createdAt: '2024-01-02T00:00:00.000Z',
      }),
    ],
    notes: [
      rec(POPFEED.note, 'n80', {
        $type: POPFEED.note,
        creativeWorkType: 'movie',
        identifiers: { tmdbId: '80' },
        title: 'Note Target',
        text: 'Already stored note.',
        createdAt: '2024-04-01T00:00:00.000Z',
      }),
    ],
  };

  const plan = planFor(exported, state);
  const pick = (predicate: (action: PlannedAction) => boolean) => plan.actions.filter(predicate);

  test('reuses every existing list, including Favorites', () => {
    expect(plan.actions.some((action) => action.kind === 'createList')).toBe(false);
  });

  test('creates missing items and moves watched items out of watchlists', () => {
    const createdItems = pick((action) => action.kind === 'createListItem');
    expect(createdItems.map((action) => [action.group, action.title])).toEqual([
      ['Watched Movies', 'Brand New Movie'],
      ['Watched Shows', 'New Complete Show'],
      ['Currently Watching Shows', 'New Ongoing Show'],
      ['Movie Watchlist', 'Brand New Watchlist Movie'],
      ['Favorites', 'Brand New Movie'],
    ]);

    const movedMovie = pick((action) => action.kind === 'updateListItem' && action.movedFrom === 'Movie Watchlist')[0]!;
    expect(movedMovie.title).toBe('On Watchlist');
    expect(movedMovie.record).toMatchObject({
      listUri: listUris.watched_movies,
      listType: 'watched_movies',
      addedAt: '2024-02-02T00:00:00.000Z',
      completedAt: '2024-02-01T00:00:00.000Z',
    });
    expect(movedMovie.before).toMatchObject({ listUri: listUris.movie_watchlist });
    expect(movedMovie.originalCid).toBe('cid-i2');
  });

  test('merges episodes into existing shows and moves watchlisted shows', () => {
    const updates = pick((action) => action.kind === 'updateListItem');
    expect(updates.map((action) => action.summary)).toEqual([
      'Move from Movie Watchlist to Watched Movies',
      'Add 1 episode to Currently Watching Shows',
      'Move from Show Watchlist to Currently Watching Shows and add 1 episode',
      'Add 2 episodes to Watched Shows',
    ]);

    const merge = updates.find((action) => action.title.startsWith('Episode Merge Show'))!;
    expect(merge.record).toMatchObject({
      title: 'Episode Merge Show - S1E2 - Something',
      listUri: listUris.currently_watching_tv_shows,
      watchedEpisodes: [
        { seasonNumber: 1, episodeNumber: 1, tmdbId: 'a1' },
        { seasonNumber: 1, episodeNumber: 2, tmdbId: 'a2' },
        { seasonNumber: 1, episodeNumber: 3, tmdbId: 'a3' },
      ],
    });
    expect(merge.addedEpisodes).toBe(1);
    expect(merge.beforeEpisodeCount).toBe(2);
    expect(merge.afterEpisodeCount).toBe(3);
    expect(merge.originalCid).toBe('cid-i10');

    const moveShow = updates.find((action) => action.movedFrom === 'Show Watchlist')!;
    expect(moveShow.record).toMatchObject({
      title: 'Watchlisted Show',
      listUri: listUris.currently_watching_tv_shows,
      listType: 'currently_watching_tv_shows',
      addedAt: '2024-01-15T00:00:00.000Z',
      watchedEpisodes: [{ seasonNumber: 1, episodeNumber: 1, tmdbId: 'c1' }],
    });

    const emptyExisting = updates.find((action) => action.title === 'Empty Existing Show')!;
    expect(emptyExisting.record.watchedEpisodes).toEqual([
      { seasonNumber: 1, episodeNumber: 1, tmdbId: 'f1' },
      { seasonNumber: 1, episodeNumber: 2, tmdbId: 'f2' },
    ]);
  });

  test('skips duplicates, does not shrink shows, and does not add library items to watchlists', () => {
    expect(plan.skipped).toEqual(
      expect.arrayContaining([
        { group: 'Watched Movies', title: 'Already Watched', kind: 'item', reason: 'Already in Watched Movies' },
        { group: 'Watched Shows', title: 'PDS Ahead Show', kind: 'item', reason: 'Already in Watched Shows' },
        { group: 'Movie Watchlist', title: 'Existing Watchlist Movie', kind: 'item', reason: 'Already in Movie Watchlist' },
        { group: 'Favorites', title: 'PDS Ahead Show', kind: 'item', reason: 'Already in Favorites' },
        { group: 'Reviews & ratings', title: 'Already Watched', kind: 'review', reason: 'A review for this already exists' },
        { group: 'Notes & comments', title: 'Note Target', kind: 'note', reason: 'This note already exists' },
        { group: 'Notes & comments', title: 'Long Comment Movie', kind: 'note', reason: 'Comment is longer than Popfeed notes allow (300 characters)' },
      ]),
    );
    // PDS Ahead Show must have no update that removes its extra episodes.
    expect(plan.actions.some((action) => action.title === 'PDS Ahead Show' && action.kind === 'updateListItem')).toBe(false);
  });

  test('creates reviews and notes, combining comments with ratings', () => {
    const reviews = pick((action) => action.kind === 'createReview');
    expect(reviews.map((action) => action.title)).toEqual(['Episode Merge Show', 'Note Target']);
    expect(reviews[0]!.record).toMatchObject({ rating: 9, text: 'Loved this show.', containsSpoilers: false });
    expect(reviews[1]!.record).toMatchObject({ rating: 6, text: '' });
    expect(plan.actions.some((action) => action.record.text === 'Already stored note.' && action.kind === 'createReview')).toBe(false);

    const notes = pick((action) => action.kind === 'createNote');
    expect(notes.map((action) => [action.title, action.record.text])).toEqual([
      ['Already Watched', 'Comment on an already reviewed movie.'],
      ['Fresh Note Movie', 'A fresh note.'],
    ]);
    expect(notes[0]!.record).toMatchObject({ containsSpoilers: true });
    expect(notes[1]!.record).toMatchObject({ containsSpoilers: true, createdAt: '2024-06-01T00:00:00.000Z' });

    expect(plan.skipped).toContainEqual({
      group: 'Notes & comments',
      title: 'Long Comment Movie',
      kind: 'note',
      reason: 'Comment is longer than Popfeed notes allow (300 characters)',
    });
  });

  test('summarises work accurately', () => {
    expect(plan.stats).toEqual({
      creates: 5 + 2 + 2,
      updates: 4,
      skipped: plan.skipped.length,
      createsByKind: { createList: 0, createListItem: 5, createReview: 2, createNote: 2 },
      addedEpisodes: 4,
    });
    expect(plan.stats.skipped).toBe(plan.skipped.length);
  });
});

describe('LIST_DEFS', () => {
  test('uses the live Popfeed list slugs', () => {
    expect(LIST_DEFS.watched_movies.listType).toBe('watched_movies');
    expect(LIST_DEFS.watched_tv_shows.listType).toBe('watched_tv_shows');
    expect(LIST_DEFS.currently_watching_tv_shows.listType).toBe('currently_watching_tv_shows');
    expect(LIST_DEFS.movie_watchlist.listType).toBe('movie_watchlist');
    expect(LIST_DEFS.tv_show_watchlist.listType).toBe('tv_show_watchlist');
  });
});
