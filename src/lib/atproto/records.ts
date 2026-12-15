import { Client } from '@atcute/client';
import type { OAuthUserAgent } from '@atcute/oauth-browser-client';
import type { ActorIdentifier } from '@atcute/lexicons';

import type { PopfeedCollection } from './config';
import { POPFEED } from './config';
import { ImportRequestError } from '../import/errors';
import type { CreateWrite, ExistingState, ImportApi, RepoRecord, UpdateWrite } from '../import/types';

type Nsid = `${string}.${string}.${string}`;

export function authedClient(agent: OAuthUserAgent): Client {
  return new Client({ handler: agent });
}

export function pdslsUrl(uri: string): string {
  return `https://pdsls.dev/${uri}`;
}

function errorText(data: { error?: string; message?: string }, fallback: string): string {
  return data.message || data.error || fallback;
}

function toImportError(status: number, data: { error?: string; message?: string }): ImportRequestError {
  const code = data.error ?? 'RequestFailed';
  const message = errorText(data, 'The PDS rejected the request.');
  const auth =
    status === 401 ||
    status === 403 ||
    /Auth|Token|Forbidden|Expired|InvalidToken|Unauthorized/i.test(code) ||
    /unauthori[sz]ed|forbidden|token (?:expired|revoked|invalid)|session (?:expired|revoked|invalid)/i.test(message);
  const retryable = !auth && (status === 408 || status === 425 || status === 429 || status >= 500);
  return new ImportRequestError(message, { retryable, auth, status, code });
}

/** Reads every record in one collection, following pagination cursors. */
export async function listAllRecords(
  client: Client,
  repo: string,
  collection: PopfeedCollection,
): Promise<RepoRecord[]> {
  const records: RepoRecord[] = [];
  let cursor: string | undefined;
  for (;;) {
    const res = await client.get('com.atproto.repo.listRecords', {
      params: {
        repo: repo as ActorIdentifier,
        collection: collection as Nsid,
        limit: 100,
        ...(cursor ? { cursor } : {}),
      },
    });
    if (!res.ok) {
      throw new Error(errorText(res.data, `Could not read ${collection} from your account.`));
    }
    for (const record of res.data.records) {
      records.push({
        uri: record.uri,
        cid: record.cid,
        value: record.value as unknown as Record<string, unknown>,
      });
    }
    cursor = res.data.cursor;
    if (!cursor || res.data.records.length === 0) break;
  }
  return records;
}

/** Loads the Popfeed collections the planner reconciles against. */
export async function loadExistingState(client: Client, repo: string): Promise<ExistingState> {
  const [lists, items, logs, reviews, notes] = await Promise.all([
    listAllRecords(client, repo, POPFEED.list),
    listAllRecords(client, repo, POPFEED.listItem),
    listAllRecords(client, repo, POPFEED.log),
    listAllRecords(client, repo, POPFEED.review),
    listAllRecords(client, repo, POPFEED.note),
  ]);
  return { lists, items, logs, reviews, notes };
}

/** Browser transport for executePlan: batched creates and compare-and-swap updates. */
export function createImportApi(client: Client, repo: string): ImportApi {
  return {
    async createBatch(writes: CreateWrite[]): Promise<void> {
      if (writes.length === 0) return;
      const res = await client.post('com.atproto.repo.applyWrites', {
        input: {
          repo: repo as ActorIdentifier,
          writes: writes.map((write) => ({
            $type: 'com.atproto.repo.applyWrites#create' as const,
            collection: write.collection as Nsid,
            rkey: write.rkey,
            value: write.value,
          })),
        },
      });
      if (!res.ok) throw toImportError(res.status, res.data);
    },

    async update(write: UpdateWrite): Promise<void> {
      const res = await client.post('com.atproto.repo.putRecord', {
        input: {
          repo: repo as ActorIdentifier,
          collection: write.collection as Nsid,
          rkey: write.rkey,
          record: write.value,
          // Compare-and-swap against the version shown in the dry run. If the
          // user edited the item in Popfeed meanwhile, the PDS rejects this.
          swapRecord: write.swapRecord as never,
        },
      });
      if (!res.ok) {
        const detail = res.data.message ?? '';
        if (/cid|swap|changed since|record.*(?:not found|does not exist)/i.test(detail)) {
          throw new ImportRequestError(
            'This item changed or was removed after the preview was made. Build a new preview to see the current version.',
            { retryable: false, status: res.status, code: res.data.error },
          );
        }
        throw toImportError(res.status, res.data);
      }
    },
  };
}
