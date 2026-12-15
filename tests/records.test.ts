import { describe, expect, test } from 'vitest';
import type { Client } from '@atcute/client';

import { POPFEED } from '../src/lib/atproto/config';
import { createImportApi, listAllRecords, loadExistingState, pdslsUrl } from '../src/lib/atproto/records';
import { ImportRequestError } from '../src/lib/import/errors';
import type { CreateWrite, UpdateWrite } from '../src/lib/import/types';

const DID = 'did:plc:testuser';

interface StubResponse {
  ok: boolean;
  status: number;
  data: unknown;
}

function stubClient(post: (method: string, options: unknown) => Promise<StubResponse>, get?: (method: string, options: unknown) => Promise<StubResponse>) {
  const calls: { kind: 'post' | 'get'; method: string; options: unknown }[] = [];
  const client = {
    post: async (method: string, options: unknown) => {
      calls.push({ kind: 'post', method, options });
      return post(method, options);
    },
    get: async (method: string, options: unknown) => {
      calls.push({ kind: 'get', method, options });
      if (!get) throw new Error('unexpected get');
      return get(method, options);
    },
  };
  return { client: client as unknown as Client, calls };
}

const createWrites: CreateWrite[] = [
  { actionId: 'a', collection: POPFEED.list, rkey: 'rk1', value: { $type: POPFEED.list, name: 'Watched Movies' } },
  { actionId: 'b', collection: POPFEED.listItem, rkey: 'rk2', value: { $type: POPFEED.listItem, title: 'A Movie' } },
];

const updateWrite: UpdateWrite = {
  actionId: 'u',
  collection: POPFEED.listItem,
  rkey: 'existing',
  value: { $type: POPFEED.listItem, title: 'Existing' },
  swapRecord: 'bafyreiexisting',
};

describe('browser import transport', () => {
  test('sends batched creates through applyWrites', async () => {
    const { client, calls } = stubClient(async () => ({ ok: true, status: 200, data: {} }));
    const api = createImportApi(client, DID);
    await api.createBatch(createWrites);
    expect(calls).toEqual([
      {
        kind: 'post',
        method: 'com.atproto.repo.applyWrites',
        options: {
          input: {
            repo: DID,
            writes: [
              {
                $type: 'com.atproto.repo.applyWrites#create',
                collection: POPFEED.list,
                rkey: 'rk1',
                value: createWrites[0]!.value,
              },
              {
                $type: 'com.atproto.repo.applyWrites#create',
                collection: POPFEED.listItem,
                rkey: 'rk2',
                value: createWrites[1]!.value,
              },
            ],
          },
        },
      },
    ]);
  });

  test('skips empty batches', async () => {
    const { client, calls } = stubClient(async () => ({ ok: true, status: 200, data: {} }));
    await createImportApi(client, DID).createBatch([]);
    expect(calls).toEqual([]);
  });

  test('updates with compare-and-swap against the dry-run CID', async () => {
    const { client, calls } = stubClient(async () => ({ ok: true, status: 200, data: {} }));
    await createImportApi(client, DID).update(updateWrite);
    expect(calls).toEqual([
      {
        kind: 'post',
        method: 'com.atproto.repo.putRecord',
        options: {
          input: {
            repo: DID,
            collection: POPFEED.listItem,
            rkey: 'existing',
            record: updateWrite.value,
            swapRecord: 'bafyreiexisting',
          },
        },
      },
    ]);
  });

  test('turns a CAS mismatch into a clear, non-retryable error', async () => {
    const { client } = stubClient(async () => ({
      ok: false,
      status: 400,
      data: { error: 'InvalidRequest', message: 'Record CID does not match the current record' },
    }));
    await expect(createImportApi(client, DID).update(updateWrite)).rejects.toMatchObject({
      name: 'ImportRequestError',
      retryable: false,
      auth: false,
      message: expect.stringMatching(/changed or was removed after the preview/),
    });
  });

  test('classifies server, rate-limit, and auth failures', async () => {
    const cases: { status: number; error: string; retryable: boolean; auth: boolean }[] = [
      { status: 500, error: 'InternalServerError', retryable: true, auth: false },
      { status: 429, error: 'RateLimitExceeded', retryable: true, auth: false },
      { status: 401, error: 'AuthRequired', retryable: false, auth: true },
      { status: 403, error: 'Forbidden', retryable: false, auth: true },
      { status: 400, error: 'InvalidRequest', retryable: false, auth: false },
    ];
    for (const item of cases) {
      const { client } = stubClient(async () => ({
        ok: false,
        status: item.status,
        data: { error: item.error, message: 'nope' },
      }));
      const error = await createImportApi(client, DID).createBatch(createWrites).catch((err: unknown) => err);
      expect(error).toBeInstanceOf(ImportRequestError);
      expect(error).toMatchObject({ retryable: item.retryable, auth: item.auth, status: item.status });
    }
  });
});

describe('reading existing Popfeed records', () => {
  test('paginates listRecords and maps uri, cid, and value', async () => {
    const pages: Record<string, StubResponse> = {
      '': {
        ok: true,
        status: 200,
        data: {
          cursor: 'page2',
          records: [{ uri: `at://${DID}/${POPFEED.list}/a`, cid: 'cid-a', value: { name: 'A' } }],
        },
      },
      page2: {
        ok: true,
        status: 200,
        data: {
          records: [{ uri: `at://${DID}/${POPFEED.list}/b`, cid: 'cid-b', value: { name: 'B' } }],
        },
      },
    };
    const { client, calls } = stubClient(
      async () => {
        throw new Error('unexpected post');
      },
      async (_method, options) => {
        const cursor = (options as { params?: { cursor?: string } }).params?.cursor ?? '';
        return pages[cursor]!;
      },
    );
    const records = await listAllRecords(client, DID, POPFEED.list);
    expect(records).toEqual([
      { uri: `at://${DID}/${POPFEED.list}/a`, cid: 'cid-a', value: { name: 'A' } },
      { uri: `at://${DID}/${POPFEED.list}/b`, cid: 'cid-b', value: { name: 'B' } },
    ]);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.options).toMatchObject({
      params: { repo: DID, collection: POPFEED.list, limit: 100 },
    });
    expect(calls[1]!.options).toMatchObject({ params: { cursor: 'page2' } });
  });

  test('loads all five collections in parallel and exposes pdsls links', async () => {
    const { client, calls } = stubClient(
      async () => {
        throw new Error('unexpected post');
      },
      async (_method, options) => {
        const collection = (options as { params?: { collection?: string } }).params?.collection ?? '';
        return {
          ok: true,
          status: 200,
          data: { records: [{ uri: `at://${DID}/${collection}/r`, cid: 'cid', value: { collection } }] },
        };
      },
    );
    const state = await loadExistingState(client, DID);
    expect(state.lists).toHaveLength(1);
    expect(state.items).toHaveLength(1);
    expect(state.logs).toHaveLength(1);
    expect(state.reviews).toHaveLength(1);
    expect(state.notes).toHaveLength(1);
    expect(calls.map((call) => (call.options as { params: { collection: string } }).params.collection).sort()).toEqual(
      [POPFEED.list, POPFEED.listItem, POPFEED.log, POPFEED.note, POPFEED.review].sort(),
    );
  });

  test('builds pdsls.dev links', () => {
    const uri = `at://${DID}/${POPFEED.listItem}/abc`;
    expect(pdslsUrl(uri)).toBe(`https://pdsls.dev/${uri}`);
  });
});
