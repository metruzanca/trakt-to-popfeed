import { createSignal, For, Show } from 'solid-js';

import { pdslsUrl } from '../lib/atproto/records';
import type { ExecutionResult } from '../lib/import/execute';
import type { ActionState, ImportPlan, PlannedAction } from '../lib/import/types';
import { ActionGroup } from './ActionGroup';
import { ActionRow } from './ActionRow';
import { Eyebrow } from './ui';

type Tab = 'created' | 'updated' | 'failed';

function groupActions(actions: PlannedAction[], key: (action: PlannedAction) => string): { group: string; actions: PlannedAction[] }[] {
  const groups: { group: string; actions: PlannedAction[] }[] = [];
  const index = new Map<string, number>();
  for (const action of actions) {
    const name = key(action);
    const existing = index.get(name);
    if (existing != null) groups[existing]!.actions.push(action);
    else {
      index.set(name, groups.length);
      groups.push({ group: name, actions: [action] });
    }
  }
  return groups;
}

export function Results(props: {
  plan: ImportPlan;
  states: Record<string, ActionState | undefined>;
  result: ExecutionResult | null;
  retrying: boolean;
  onRetry: (ids: string[]) => void;
  onReset: () => void;
}) {
  const created = () =>
    props.plan.actions.filter((action) => props.states[action.id]?.status === 'created');
  const updated = () =>
    props.plan.actions.filter((action) => props.states[action.id]?.status === 'updated');
  const failed = () =>
    props.plan.actions.filter((action) => {
      const status = props.states[action.id]?.status;
      return status === 'failed' || status === 'blocked';
    });

  const initialTab = (): Tab => (created().length > 0 ? 'created' : updated().length > 0 ? 'updated' : 'failed');
  const [tab, setTab] = createSignal<Tab>(initialTab());

  const createdGroups = () => groupActions(created(), (action) => action.group);
  const tabs = (): { id: Tab; label: string; count: number }[] => [
    { id: 'created', label: 'Created records', count: created().length },
    { id: 'updated', label: 'Updated records', count: updated().length },
    { id: 'failed', label: 'Not written', count: failed().length },
  ];
  const allDone = () => failed().length === 0 && props.plan.actions.length > 0;
  const accountUrl = () => pdslsUrl(`at://${props.plan.did}/social.popfeed.feed.listItem`);

  const retryFailed = () => {
    const ids = failed().map((action) => action.id);
    if (ids.length > 0) props.onRetry(ids);
  };

  return (
    <section class="space-y-5" aria-labelledby="results-title">
      <div class="card p-6 sm:p-7">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Eyebrow label={allDone() ? 'Import complete' : 'Import finished with issues'} />
            <h2 id="results-title" class="mt-2 text-2xl font-black tracking-tight text-slate-900 dark:text-white">
              {allDone() ? 'Your records are live' : 'Some records still need attention'}
            </h2>
            <p class="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {allDone()
                ? `${created().length} ${created().length === 1 ? 'record was' : 'records were'} created${
                    updated().length > 0 ? ` and ${updated().length} existing ${updated().length === 1 ? 'item was' : 'items were'} updated` : ''
                  } in your atproto account. ${props.plan.stats.skipped} skipped ${props.plan.stats.skipped === 1 ? 'entry was' : 'entries were'} left untouched.`
                : 'Records that were written are listed below. Nothing was deleted. Retry the remaining actions, or sign in again first if your session expired.'}
            </p>
          </div>
          <a href={accountUrl()} target="_blank" rel="noopener noreferrer" class="btn-secondary shrink-0">
            View on pdsls
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="h-3.5 w-3.5" aria-hidden="true">
              <path d="M15 3h6v6" />
              <path d="M10 14 21 3" />
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
            </svg>
          </a>
        </div>

        <div class="mt-6 grid gap-3 sm:grid-cols-4">
          <div class="rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] p-4 dark:border-emerald-400/15 dark:bg-emerald-400/[0.06]">
            <p class="section-label text-emerald-700 dark:text-emerald-300">Created</p>
            <p class="mt-1 text-3xl font-black tabular-nums text-slate-900 dark:text-white">{created().length}</p>
          </div>
          <div class="rounded-2xl border border-sky-500/20 bg-sky-500/[0.06] p-4 dark:border-sky-400/15 dark:bg-sky-400/[0.06]">
            <p class="section-label text-sky-700 dark:text-sky-300">Updated</p>
            <p class="mt-1 text-3xl font-black tabular-nums text-slate-900 dark:text-white">{updated().length}</p>
          </div>
          <div
            class={`rounded-2xl border p-4 ${
              failed().length > 0
                ? 'border-rose-500/25 bg-rose-500/[0.07] dark:border-rose-400/20 dark:bg-rose-400/[0.06]'
                : 'border-slate-200/70 bg-slate-500/[0.04] dark:border-white/10 dark:bg-white/[0.03]'
            }`}
          >
            <p class={`section-label ${failed().length > 0 ? 'text-rose-700 dark:text-rose-300' : ''}`}>Not written</p>
            <p class="mt-1 text-3xl font-black tabular-nums text-slate-900 dark:text-white">{failed().length}</p>
          </div>
          <div class="rounded-2xl border border-slate-200/70 bg-slate-500/[0.04] p-4 dark:border-white/10 dark:bg-white/[0.03]">
            <p class="section-label">Skipped</p>
            <p class="mt-1 text-3xl font-black tabular-nums text-slate-900 dark:text-white">{props.plan.stats.skipped}</p>
          </div>
        </div>
      </div>

      <Show when={failed().length > 0}>
        <div class="rounded-2xl border border-rose-500/25 bg-rose-500/[0.06] p-4 dark:border-rose-400/20 dark:bg-rose-400/[0.06]" role="alert">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p class="text-sm font-semibold text-rose-800 dark:text-rose-200">
                {failed().length} {failed().length === 1 ? 'record was' : 'records were'} not written
              </p>
              <p class="mt-1 text-xs leading-relaxed text-rose-700/80 dark:text-rose-300/80">
                {props.result?.aborted
                  ? props.result.abortMessage ?? 'The import stopped because the session was rejected.'
                  : 'These actions did not succeed. Retrying sends only the failed actions again with the same record keys.'}
              </p>
            </div>
            <button type="button" class="btn-primary" disabled={props.retrying} onClick={retryFailed}>
              {props.retrying ? 'Retrying…' : `Retry ${failed().length} failed`}
            </button>
          </div>
        </div>
      </Show>

      <div class="flex flex-wrap items-center gap-2" role="tablist" aria-label="Import results">
        <For each={tabs()}>
          {(item) => (
            <button
              type="button"
              role="tab"
              aria-selected={tab() === item.id}
              onClick={() => setTab(item.id)}
              class={`inline-flex cursor-pointer items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition-colors ${
                tab() === item.id
                  ? 'bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-900'
                  : 'border border-slate-200/80 bg-white/50 text-slate-600 hover:bg-white hover:text-slate-900 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/[0.07] dark:hover:text-white'
              }`}
            >
              {item.label}
              <span
                class={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                  tab() === item.id ? 'bg-white/15 text-white dark:bg-slate-900/10 dark:text-slate-900' : 'bg-slate-500/10 text-slate-500 dark:bg-white/[0.07] dark:text-slate-400'
                }`}
              >
                {item.count}
              </span>
            </button>
          )}
        </For>
      </div>

      <Show when={tab() === 'created'}>
        <div class="space-y-3" role="tabpanel" aria-label="Created records">
          <Show when={created().length > 0} fallback={<EmptyPanel text="No new records were created." />}>
            <For each={createdGroups()}>
              {(group) => <ActionGroup group={group.group} actions={group.actions} states={props.states} />}
            </For>
          </Show>
        </div>
      </Show>

      <Show when={tab() === 'updated'}>
        <div class="space-y-3" role="tabpanel" aria-label="Updated records">
          <Show when={updated().length > 0} fallback={<EmptyPanel text="No existing records were updated." />}>
            <ActionGroup group="Updated & moved" actions={updated()} states={props.states} />
          </Show>
        </div>
      </Show>

      <Show when={tab() === 'failed'}>
        <div class="space-y-3" role="tabpanel" aria-label="Records not written">
          <Show when={failed().length > 0} fallback={<EmptyPanel text="Everything was written. There are no failures." />}>
            <div class="card overflow-hidden">
              <ul class="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                <For each={failed()}>
                  {(action) => <ActionRow action={action} state={props.states[action.id]} />}
                </For>
              </ul>
            </div>
          </Show>
        </div>
      </Show>

      <div class="card flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
        <div class="min-w-0">
          <p class="text-sm font-semibold text-slate-900 dark:text-white">Done with this export?</p>
          <p class="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Uploading another export runs a fresh dry run against your current library, so records written here are
            skipped automatically.
          </p>
        </div>
        <button type="button" class="btn-secondary" disabled={props.retrying} onClick={() => props.onReset()}>
          Import another export
        </button>
      </div>
    </section>
  );
}

function EmptyPanel(props: { text: string }) {
  return (
    <div class="card px-5 py-8 text-center">
      <p class="text-sm text-slate-600 dark:text-slate-300">{props.text}</p>
    </div>
  );
}
