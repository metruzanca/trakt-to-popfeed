import { ImportRequestError } from './errors';
import type { ActionState, CreateWrite, ImportApi, ImportPlan, PlannedAction, UpdateWrite } from './types';

export interface ExecuteOptions {
  /** Restrict the run to specific action ids (used to retry failed actions). */
  actionIds?: ReadonlySet<string>;
  batchSize?: number;
  maxAttempts?: number;
  sleep?: (ms: number) => Promise<void>;
  onState?: (actionId: string, state: ActionState) => void;
  onProgress?: (done: number, total: number) => void;
}

export interface ExecutionResult {
  aborted: boolean;
  abortMessage?: string;
  /** Number of actions the run attempted to write, including failed ones. */
  attempted: number;
}

interface Step {
  actions: PlannedAction[];
  run: () => Promise<void>;
}

const RETRY_DELAYS_MS = [500, 1500, 4000];

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function classifyError(error: unknown): { message: string; retryable: boolean; auth: boolean } {
  if (error instanceof ImportRequestError) {
    return { message: error.message, retryable: error.retryable, auth: error.auth };
  }
  const message = error instanceof Error && error.message ? error.message : 'Network request failed';
  // Fetch failures and unknown transport errors are usually transient; a
  // message that clearly points at the session is treated as an auth failure.
  const auth = /unauthori[sz]ed|forbidden|token (?:expired|revoked|invalid)|session (?:expired|revoked|invalid)/i.test(message);
  return { message, retryable: !auth, auth };
}

function chunk<T>(items: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += size) batches.push(items.slice(index, index + size));
  return batches;
}

function createWrite(action: PlannedAction): CreateWrite {
  return { actionId: action.id, collection: action.collection, rkey: action.rkey, value: action.record };
}

function updateWrite(action: PlannedAction): UpdateWrite {
  if (!action.originalCid) {
    throw new ImportRequestError('This update is missing the original record version, so it was not attempted.', {
      retryable: false,
    });
  }
  return {
    actionId: action.id,
    collection: action.collection,
    rkey: action.rkey,
    value: action.record,
    swapRecord: action.originalCid,
  };
}

/**
 * Writes a plan to a PDS. Creates run in batches through applyWrites (atomic
 * per batch); existing items are updated one by one with compare-and-swap.
 * Lists are created before items that point at them. A failed batch never
 * claims individual records were created, because applyWrites is atomic.
 */
export async function executePlan(
  plan: ImportPlan,
  api: ImportApi,
  options: ExecuteOptions = {},
): Promise<ExecutionResult> {
  const batchSize = Math.max(1, Math.min(options.batchSize ?? 50, 200));
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const sleep = options.sleep ?? defaultSleep;
  const selected = options.actionIds
    ? plan.actions.filter((action) => options.actionIds!.has(action.id))
    : plan.actions;

  const listCreates = selected.filter((action) => action.kind === 'createList');
  const otherCreates = selected.filter((action) => action.kind !== 'createList' && action.kind !== 'updateListItem');
  const updates = selected.filter((action) => action.kind === 'updateListItem');

  const steps: Step[] = [];
  for (const actions of chunk(listCreates, batchSize)) {
    steps.push({ actions, run: () => api.createBatch(actions.map(createWrite)) });
  }
  for (const actions of chunk(otherCreates, batchSize)) {
    steps.push({ actions, run: () => api.createBatch(actions.map(createWrite)) });
  }
  for (const action of updates) {
    steps.push({ actions: [action], run: () => api.update(updateWrite(action)) });
  }

  const total = selected.length;
  let done = 0;
  const advance = (count: number) => {
    done += count;
    options.onProgress?.(done, total);
  };

  async function runStep(step: Step): Promise<{ ok: true } | { ok: false; message: string; auth: boolean }> {
    let attempt = 0;
    for (;;) {
      try {
        await step.run();
        return { ok: true };
      } catch (error) {
        const info = classifyError(error);
        if (info.auth) return { ok: false, message: info.message, auth: true };
        attempt += 1;
        if (info.retryable && attempt < maxAttempts) {
          const delay = RETRY_DELAYS_MS[Math.min(attempt - 1, RETRY_DELAYS_MS.length - 1)] ?? 4000;
          await sleep(delay);
          continue;
        }
        return { ok: false, message: info.message, auth: false };
      }
    }
  }

  options.onProgress?.(0, total);

  for (let stepIndex = 0; stepIndex < steps.length; stepIndex += 1) {
    const step = steps[stepIndex]!;
    const result = await runStep(step);
    if (result.ok) {
      for (const action of step.actions) {
        options.onState?.(action.id, { status: action.kind === 'updateListItem' ? 'updated' : 'created' });
      }
      advance(step.actions.length);
      continue;
    }

    if (result.auth) {
      const message = `Your session was rejected (${result.message}). Sign in again, then preview the import again.`;
      for (let rest = stepIndex; rest < steps.length; rest += 1) {
        for (const action of steps[rest]!.actions) {
          options.onState?.(action.id, { status: 'blocked', error: message });
        }
      }
      const remaining = steps.slice(stepIndex).reduce((sum, item) => sum + item.actions.length, 0);
      advance(remaining);
      return { aborted: true, abortMessage: message, attempted: steps.slice(0, stepIndex).reduce((sum, item) => sum + item.actions.length, 0) };
    }

    for (const action of step.actions) {
      options.onState?.(action.id, { status: 'failed', error: result.message });
    }
    advance(step.actions.length);
  }

  return { aborted: false, attempted: total };
}
