import { describe, expect, test } from 'vitest';

import { POPFEED } from '../src/lib/atproto/config';
import { ImportRequestError } from '../src/lib/import/errors';
import { executePlan } from '../src/lib/import/execute';
import { buildImportPlan } from '../src/lib/import/plan';
import type { ActionState, CreateWrite, ImportApi, ImportPlan, PlannedAction, UpdateWrite } from '../src/lib/import/types';
import { normalizeTrakt } from '../src/lib/trakt/normalize';
import { readTraktZip } from '../src/lib/trakt/readZip';
import { makeExport, makeZip } from './helpers';

const DID = 'did:plc:testuser';

function freshPlan(): ImportPlan {
  const exported = normalizeTrakt(readTraktZip(makeZip(makeExport())));
  let n = 0;
  return buildImportPlan(exported, { lists: [], items: [], logs: [], reviews: [], notes: [] }, {
    did: DID,
    now: '2025-01-01T00:00:00.000Z',
    nextRkey: () => `rk${String(++n).padStart(4, '0')}`,
  });
}

function withUpdate(plan: ImportPlan): PlannedAction {
  const update: PlannedAction = {
    id: 'update:existing-item',
    kind: 'updateListItem',
    collection: POPFEED.listItem,
    rkey: 'existingitem',
    uri: `at://${DID}/${POPFEED.listItem}/existingitem`,
    group: 'Updates & moves',
    title: 'Existing Show',
    summary: 'Add 1 episode to Watched Shows',
    record: { $type: POPFEED.listItem, title: 'Existing Show', watchedEpisodes: [{ seasonNumber: 1, episodeNumber: 1 }] },
    before: { $type: POPFEED.listItem, title: 'Existing Show', watchedEpisodes: [] },
    originalCid: 'cid-existing',
    addedEpisodes: 1,
  };
  plan.actions.push(update);
  return update;
}

interface RecordedCall {
  type: 'createBatch' | 'update';
  actionIds: string[];
  writes?: CreateWrite[];
  update?: UpdateWrite;
}

type Behavior = (call: RecordedCall, attempt: number) => void | Promise<void>;

class FakeApi implements ImportApi {
  calls: RecordedCall[] = [];
  attempts = new Map<string, number>();

  constructor(private readonly behavior?: Behavior) {}

  private key(call: RecordedCall): string {
    return `${call.type}:${call.actionIds.join(',')}`;
  }

  private async run(call: RecordedCall): Promise<void> {
    this.calls.push(call);
    const key = this.key(call);
    const attempt = (this.attempts.get(key) ?? 0) + 1;
    this.attempts.set(key, attempt);
    await this.behavior?.(call, attempt);
  }

  async createBatch(writes: CreateWrite[]): Promise<void> {
    await this.run({
      type: 'createBatch',
      actionIds: writes.map((write) => write.actionId),
      writes,
    });
  }

  async update(write: UpdateWrite): Promise<void> {
    await this.run({ type: 'update', actionIds: [write.actionId], update: write });
  }
}

function statesRecorder() {
  const states = new Map<string, ActionState>();
  const history: [string, ActionState][] = [];
  return {
    states,
    history,
    onState: (id: string, state: ActionState) => {
      states.set(id, state);
      history.push([id, state]);
    },
  };
}

const noSleep = async () => {};

describe('executePlan', () => {
  test('creates lists first, batches creates, then applies updates with compare-and-swap', async () => {
    const plan = freshPlan();
    const update = withUpdate(plan);
    const api = new FakeApi();
    const recorder = statesRecorder();
    const progress: [number, number][] = [];

    const result = await executePlan(plan, api, {
      batchSize: 5,
      maxAttempts: 1,
      sleep: noSleep,
      onState: recorder.onState,
      onProgress: (done, total) => progress.push([done, total]),
    });

    expect(result).toEqual({ aborted: false, attempted: 23 });
    expect(api.calls.map((call) => [call.type, call.actionIds.length])).toEqual([
      ['createBatch', 5],
      ['createBatch', 1],
      ['createBatch', 5],
      ['createBatch', 5],
      ['createBatch', 5],
      ['createBatch', 1],
      ['update', 1],
    ]);

    const firstBatch = api.calls[0]!.writes!;
    const secondBatch = api.calls[1]!.writes!;
    expect(firstBatch.every((write) => write.collection === POPFEED.list)).toBe(true);
    expect(secondBatch.every((write) => write.collection === POPFEED.list)).toBe(true);
    // No batch mixes list creation with list items.
    expect(api.calls[2]!.writes!.every((write) => write.collection !== POPFEED.list)).toBe(true);

    const updateCall = api.calls[6]!.update!;
    expect(updateCall).toEqual({
      actionId: update.id,
      collection: POPFEED.listItem,
      rkey: 'existingitem',
      value: update.record,
      swapRecord: 'cid-existing',
    });

    for (const action of plan.actions) {
      const status = action.kind === 'updateListItem' ? 'updated' : 'created';
      expect(recorder.states.get(action.id)).toEqual({ status });
    }
    expect(progress[0]).toEqual([0, 23]);
    expect(progress.at(-1)).toEqual([23, 23]);
  });

  test('retries transient failures with backoff before reporting success', async () => {
    const plan = freshPlan();
    const delays: number[] = [];
    const api = new FakeApi((_call, attempt) => {
      if (attempt < 3) {
        throw new ImportRequestError('Rate limited', { retryable: true, status: 429 });
      }
    });
    const recorder = statesRecorder();

    const result = await executePlan(plan, api, {
      maxAttempts: 3,
      sleep: async (ms) => {
        delays.push(ms);
      },
      onState: recorder.onState,
    });

    expect(result.aborted).toBe(false);
    expect(delays.slice(0, 2)).toEqual([500, 1500]);
    expect([...recorder.states.values()].every((state) => state.status === 'created')).toBe(true);
    // Two batches (lists, then everything else) and three attempts per batch.
    expect(api.calls).toHaveLength(6);
  });

  test('marks an atomic batch as failed without claiming partial creates and continues', async () => {
    const plan = freshPlan();
    const listCreateIds = new Set(
      plan.actions.filter((action) => action.kind === 'createList').map((action) => action.id),
    );
    let failedBatchIds: string[] = [];
    const api = new FakeApi((call) => {
      if (call.type === 'createBatch' && call.actionIds.some((id) => !listCreateIds.has(id)) && failedBatchIds.length === 0) {
        failedBatchIds = call.actionIds;
        throw new ImportRequestError('Invalid record', { retryable: false });
      }
    });
    const recorder = statesRecorder();

    const result = await executePlan(plan, api, { maxAttempts: 3, sleep: noSleep, onState: recorder.onState });

    expect(result.aborted).toBe(false);
    expect(failedBatchIds.length).toBeGreaterThan(0);
    for (const id of failedBatchIds) {
      expect(recorder.states.get(id)).toEqual({ status: 'failed', error: 'Invalid record' });
    }
    const failedCount = [...recorder.states.values()].filter((state) => state.status === 'failed').length;
    expect(failedCount).toBe(failedBatchIds.length);
    expect([...recorder.states.values()].filter((state) => state.status === 'created').length).toBe(
      plan.actions.length - failedBatchIds.length,
    );
  });

  test('blocks remaining actions and stops on an authentication failure', async () => {
    const plan = freshPlan();
    let calls = 0;
    const api = new FakeApi((call) => {
      calls += 1;
      if (calls === 2) {
        throw new ImportRequestError('Token expired', { auth: true, status: 401 });
      }
      // sanity: the call shape is unused beyond counting
      void call;
    });
    const recorder = statesRecorder();

    const result = await executePlan(plan, api, {
      batchSize: 1,
      maxAttempts: 3,
      sleep: noSleep,
      onState: recorder.onState,
    });

    expect(result.aborted).toBe(true);
    expect(result.abortMessage).toMatch(/Session rejected the write/);
    // Only the successful first call and the rejected second call reached the API.
    expect(calls).toBe(2);
    const statuses = [...recorder.states.values()].map((state) => state.status);
    expect(statuses.filter((status) => status === 'created')).toHaveLength(1);
    expect(statuses.filter((status) => status === 'blocked')).toHaveLength(plan.actions.length - 1);
    expect(statuses).not.toContain('failed');
  });

  test('marks a CAS update conflict as failed with the record version it used', async () => {
    const plan = freshPlan();
    const update = withUpdate(plan);
    const api = new FakeApi((call) => {
      if (call.type === 'update') {
        throw new ImportRequestError('Record CID does not match', { retryable: false, status: 400 });
      }
    });
    const recorder = statesRecorder();

    const result = await executePlan(plan, api, { maxAttempts: 3, sleep: noSleep, onState: recorder.onState });

    expect(result.aborted).toBe(false);
    expect(api.calls.at(-1)!.update!.swapRecord).toBe(update.originalCid);
    expect(recorder.states.get(update.id)).toEqual({ status: 'failed', error: 'Record CID does not match' });
    expect([...recorder.states.values()].filter((state) => state.status === 'created')).toHaveLength(plan.actions.length - 1);
  });

  test('can retry only the selected failed actions', async () => {
    const plan = freshPlan();
    const ids = plan.actions.filter((action) => action.kind === 'createNote' || action.kind === 'createList').map((action) => action.id);
    const api = new FakeApi();
    const recorder = statesRecorder();

    const result = await executePlan(plan, api, {
      actionIds: new Set(ids),
      maxAttempts: 1,
      sleep: noSleep,
      onState: recorder.onState,
    });

    expect(result.attempted).toBe(ids.length);
    expect([...recorder.states.keys()].sort()).toEqual([...ids].sort());
    expect(api.calls.flatMap((call) => call.actionIds).sort()).toEqual([...ids].sort());
  });

  test('treats unknown transport errors as retryable and gives up after maxAttempts', async () => {
    const plan = freshPlan();
    const api = new FakeApi(() => {
      throw new TypeError('Failed to fetch');
    });
    const recorder = statesRecorder();
    const delays: number[] = [];

    const result = await executePlan(plan, api, {
      batchSize: 50,
      maxAttempts: 3,
      sleep: async (ms) => {
        delays.push(ms);
      },
      onState: recorder.onState,
    });

    expect(result.aborted).toBe(false);
    // Two batches, three attempts each.
    expect(api.calls).toHaveLength(6);
    expect(delays).toEqual([500, 1500, 500, 1500]);
    expect([...recorder.states.values()].every((state) => state.status === 'failed' && state.error === 'Failed to fetch')).toBe(true);
  });
});
