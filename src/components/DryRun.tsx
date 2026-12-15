import { createSignal, For, Show } from 'solid-js';

import type { ActionState, ImportPlan, PlannedAction, SkippedItem } from '../lib/import/types';
import { ActionGroup } from './ActionGroup';
import { Eyebrow } from './ui';

type Tab = 'planned' | 'updates' | 'skipped' | 'excluded';

function groupActions(actions: PlannedAction[]): { group: string; actions: PlannedAction[] }[] {
  const groups: { group: string; actions: PlannedAction[] }[] = [];
  const index = new Map<string, number>();
  for (const action of actions) {
    const existing = index.get(action.group);
    if (existing != null) {
      groups[existing]!.actions.push(action);
    } else {
      index.set(action.group, groups.length);
      groups.push({ group: action.group, actions: [action] });
    }
  }
  return groups;
}

function groupSkipped(items: SkippedItem[]): { group: string; items: SkippedItem[] }[] {
  const groups: { group: string; items: SkippedItem[] }[] = [];
  const index = new Map<string, number>();
  for (const item of items) {
    const existing = index.get(item.group);
    if (existing != null) {
      groups[existing]!.items.push(item);
    } else {
      index.set(item.group, groups.length);
      groups.push({ group: item.group, items: [item] });
    }
  }
  return groups;
}

function statBreakdown(plan: ImportPlan): string {
  const parts: string[] = [];
  const { createsByKind } = plan.stats;
  if (createsByKind.createList) parts.push(`${createsByKind.createList} ${createsByKind.createList === 1 ? 'list' : 'lists'}`);
  if (createsByKind.createLog) parts.push(`${createsByKind.createLog} show ${createsByKind.createLog === 1 ? 'log' : 'logs'}`);
  if (createsByKind.createListItem) parts.push(`${createsByKind.createListItem} list ${createsByKind.createListItem === 1 ? 'item' : 'items'}`);
  if (createsByKind.createReview) parts.push(`${createsByKind.createReview} ${createsByKind.createReview === 1 ? 'review' : 'reviews'}`);
  if (createsByKind.createNote) parts.push(`${createsByKind.createNote} ${createsByKind.createNote === 1 ? 'note' : 'notes'}`);
  return parts.join(' · ');
}

export function DryRun(props: {
  plan: ImportPlan;
  states: Record<string, ActionState | undefined>;
  importing: boolean;
  onApprove: () => void;
  onReset: () => void;
}) {
  const initialTab = (): Tab => {
    if (props.plan.stats.creates > 0) return 'planned';
    if (props.plan.stats.updates > 0) return 'updates';
    if (props.plan.stats.skipped > 0) return 'skipped';
    return 'excluded';
  };
  const [tab, setTab] = createSignal<Tab>(initialTab());

  const createActions = () => props.plan.actions.filter((action) => action.kind !== 'updateListItem');
  const updateActions = () => props.plan.actions.filter((action) => action.kind === 'updateListItem');
  const createGroups = () => groupActions(createActions());
  const skippedGroups = () => groupSkipped(props.plan.skipped);

  const total = () => props.plan.actions.length;
  const done = () =>
    props.plan.actions.filter((action) => {
      const status = props.states[action.id]?.status;
      return status != null && status !== 'planned';
    }).length;
  const percent = () => (total() === 0 ? 0 : Math.round((done() / total()) * 100));

  const tabs = (): { id: Tab; label: string; count: number }[] => [
    { id: 'planned', label: 'New records', count: props.plan.stats.creates },
    { id: 'updates', label: 'Updates & moves', count: props.plan.stats.updates },
    { id: 'skipped', label: 'Skipped', count: props.plan.stats.skipped },
    { id: 'excluded', label: 'Not imported', count: props.plan.excluded.length },
  ];

  const summary = () =>
    total() === 0
      ? 'Nothing to add. Your Popfeed library already has everything this export contains.'
      : `This will add ${props.plan.stats.creates} new ${props.plan.stats.creates === 1 ? 'entry' : 'entries'}${
          props.plan.stats.updates > 0 ? ` and update ${props.plan.stats.updates} existing ${props.plan.stats.updates === 1 ? 'item' : 'items'}` : ''
        } in your Popfeed account. Nothing is deleted.`;

  return (
    <section class="space-y-5" aria-labelledby="dry-run-title">
      <div class="card p-6 sm:p-7">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Eyebrow label="Import preview" />
            <h2 id="dry-run-title" class="mt-2 text-2xl font-black tracking-tight text-slate-900 dark:text-white">
              Review before anything changes
            </h2>
            <p class="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">{summary()}</p>
          </div>
          <Show when={props.plan.exportProfile?.username || props.plan.exportProfile?.name}>
            <div class="rounded-2xl border border-slate-200/70 bg-white/50 px-4 py-2.5 text-right dark:border-white/10 dark:bg-white/[0.03]">
              <p class="section-label">Trakt export</p>
              <p class="mt-0.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
                {props.plan.exportProfile?.username ?? props.plan.exportProfile?.name}
              </p>
            </div>
          </Show>
        </div>

        <div class="mt-6 grid gap-3 sm:grid-cols-3">
          <div class="rounded-2xl border border-sky-500/20 bg-sky-500/[0.06] p-4 dark:border-sky-400/15 dark:bg-sky-400/[0.06]">
            <p class="section-label text-sky-700 dark:text-sky-300">New records</p>
            <p class="mt-1 text-3xl font-black tabular-nums text-slate-900 dark:text-white">{props.plan.stats.creates}</p>
            <p class="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{statBreakdown(props.plan) || 'None'}</p>
          </div>
          <div class="rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] p-4 dark:border-amber-400/15 dark:bg-amber-400/[0.06]">
            <p class="section-label text-amber-700 dark:text-amber-300">Updates & moves</p>
            <p class="mt-1 text-3xl font-black tabular-nums text-slate-900 dark:text-white">{props.plan.stats.updates}</p>
            <p class="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {props.plan.stats.addedEpisodes > 0
                ? `${props.plan.stats.addedEpisodes} missing episodes merged into existing shows`
                : 'Existing items keep their episodes and titles'}
            </p>
          </div>
          <div class="rounded-2xl border border-slate-200/70 bg-slate-500/[0.04] p-4 dark:border-white/10 dark:bg-white/[0.03]">
            <p class="section-label">Skipped</p>
            <p class="mt-1 text-3xl font-black tabular-nums text-slate-900 dark:text-white">{props.plan.stats.skipped}</p>
            <p class="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Already in your library, unchanged, or not representable
            </p>
          </div>
        </div>
      </div>

      <Show when={props.plan.warnings.length > 0}>
        <div class="rounded-2xl border border-amber-500/25 bg-amber-500/[0.07] p-4 dark:border-amber-400/20 dark:bg-amber-400/[0.06]" role="status">
          <p class="text-sm font-semibold text-amber-800 dark:text-amber-200">Some parts of the export were skipped</p>
          <ul class="mt-2 list-inside list-disc space-y-1 text-xs leading-relaxed text-amber-800/90 dark:text-amber-200/80">
            <For each={props.plan.warnings}>{(warning) => <li>{warning}</li>}</For>
          </ul>
        </div>
      </Show>

      <div class="flex flex-wrap items-center gap-2" role="tablist" aria-label="Import preview sections">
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

      <Show when={tab() === 'planned'}>
        <div class="space-y-3" role="tabpanel" aria-label="New records">
          <Show
            when={createActions().length > 0}
            fallback={<EmptyTab text="No new records are planned. Check the Updates & moves tab." />}
          >
            <For each={createGroups()}>
              {(group) => <ActionGroup group={group.group} actions={group.actions} states={props.states} />}
            </For>
          </Show>
        </div>
      </Show>

      <Show when={tab() === 'updates'}>
        <div class="space-y-3" role="tabpanel" aria-label="Updates and moves">
          <Show
            when={updateActions().length > 0}
            fallback={<EmptyTab text="No existing items need to be changed." />}
          >
            <div class="rounded-2xl border border-amber-500/20 bg-amber-500/[0.05] px-4 py-3 text-xs leading-relaxed text-amber-800 dark:border-amber-400/15 dark:bg-amber-400/[0.05] dark:text-amber-200">
              Existing items are updated in place. Episodes already in your library are kept even when this export is
              older, titles and artwork are left alone, and each update checks that the item has not changed since this
              preview was made.
            </div>
            <ActionGroup group="Updates & moves" actions={updateActions()} states={props.states} />
          </Show>
        </div>
      </Show>

      <Show when={tab() === 'skipped'}>
        <div class="space-y-3" role="tabpanel" aria-label="Skipped">
          <Show when={props.plan.skipped.length > 0} fallback={<EmptyTab text="Nothing was skipped." />}>
            <For each={skippedGroups()}>
              {(group) => (
                <div class="card overflow-hidden">
                  <div class="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                    <h3 class="text-sm font-bold text-slate-900 dark:text-white">{group.group}</h3>
                    <span class="badge bg-slate-500/10 text-slate-600 dark:bg-white/[0.07] dark:text-slate-300">{group.items.length}</span>
                  </div>
                  <ul class="hairline divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                    <For each={group.items}>
                      {(item) => (
                        <li class="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-2.5 sm:px-5">
                          <span class="min-w-0 flex-1 text-sm font-medium text-slate-800 dark:text-slate-200">{item.title}</span>
                          <span class="text-xs text-slate-500 dark:text-slate-400">{item.reason}</span>
                        </li>
                      )}
                    </For>
                  </ul>
                </div>
              )}
            </For>
          </Show>
        </div>
      </Show>

      <Show when={tab() === 'excluded'}>
        <div class="space-y-3" role="tabpanel" aria-label="Not imported">
          <Show when={props.plan.excluded.length > 0} fallback={<EmptyTab text="No excluded data was found in this export." />}>
            <div class="card overflow-hidden">
              <ul class="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                <For each={props.plan.excluded}>
                  {(group) => (
                    <li class="flex items-start gap-3 px-4 py-3.5 sm:px-5">
                      <span class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-500/10 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" class="h-3.5 w-3.5">
                          <path d="M5 12h14" />
                        </svg>
                      </span>
                      <div class="min-w-0">
                        <p class="text-sm font-semibold text-slate-900 dark:text-white">{group.label}</p>
                        <p class="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{group.detail}</p>
                      </div>
                    </li>
                  )}
                </For>
              </ul>
            </div>
          </Show>
        </div>
      </Show>

      <div class="card p-5 sm:p-6">
        <Show
          when={!props.importing}
          fallback={
            <div aria-live="polite">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <p class="text-sm font-semibold text-slate-900 dark:text-white">Saving to your account…</p>
                <p class="text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
                  {done()} of {total()} records
                </p>
              </div>
              <div
                class="mt-3 h-2 overflow-hidden rounded-full bg-slate-500/10 dark:bg-white/[0.08]"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={total()}
                aria-valuenow={done()}
              >
                <div class="h-full rounded-full bg-gradient-to-r from-sky-500 to-blue-600 transition-all duration-300" style={{ width: `${percent()}%` }} />
              </div>
              <p class="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Keep this tab open until it finishes. Items are saved in small batches; don't edit them in Popfeed
                while the import is running.
              </p>
            </div>
          }
        >
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div class="min-w-0">
              <p class="text-sm font-semibold text-slate-900 dark:text-white">
                {total() === 0 ? 'Nothing to import' : `Ready to import ${total()} ${total() === 1 ? 'entry' : 'entries'}`}
              </p>
              <p class="mt-1 max-w-xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Everything goes straight to your atproto account through OAuth. New items are added and existing ones
                only get missing episodes; nothing is deleted.
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" class="btn-secondary" onClick={() => props.onReset()}>
                Choose another file
              </button>
              <button type="button" class="btn-primary" disabled={total() === 0} onClick={() => props.onApprove()}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" class="h-4 w-4" aria-hidden="true">
                  <path d="M12 3v12" />
                  <path d="m7 8 5-5 5 5" />
                  <path d="M5 21h14" />
                </svg>
                Approve and import {total() > 0 ? `${total()} ${total() === 1 ? 'record' : 'records'}` : ''}
              </button>
            </div>
          </div>
        </Show>
      </div>
    </section>
  );
}

function EmptyTab(props: { text: string }) {
  return (
    <div class="card px-5 py-8 text-center">
      <div class="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-slate-500/10 text-slate-400 dark:bg-white/[0.06]">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="h-5 w-5" aria-hidden="true">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </div>
      <p class="mt-3 text-sm text-slate-600 dark:text-slate-300">{props.text}</p>
    </div>
  );
}
