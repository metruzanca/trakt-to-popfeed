import { Show } from 'solid-js';

import { pdslsUrl } from '../lib/atproto/records';
import type { ActionState, ActionStatus, PlannedAction } from '../lib/import/types';
import { CopyButton, JsonDetails } from './JsonDetails';
import { Pill } from './ui';

const STATUS_META: Record<ActionStatus, { label: string; tone: 'slate' | 'green' | 'rose' | 'amber' }> = {
  planned: { label: 'New', tone: 'slate' },
  created: { label: 'Added', tone: 'green' },
  updated: { label: 'Updated', tone: 'green' },
  failed: { label: 'Not added', tone: 'rose' },
  blocked: { label: 'Not added', tone: 'amber' },
};

function shortCollection(collection: string): string {
  return collection.replace('social.popfeed.feed.', '');
}

export function ActionRow(props: {
  action: PlannedAction;
  state?: ActionState;
  showUri?: boolean;
}) {
  const status = () => props.state?.status ?? 'planned';
  const isUpdate = () => props.action.kind === 'updateListItem';
  const meta = () =>
    status() === 'planned'
      ? { label: isUpdate() ? 'Will update' : 'New', tone: 'slate' as const }
      : STATUS_META[status()];
  const isDone = () => status() === 'created' || status() === 'updated';
  const episodeDetail = () => {
    const action = props.action;
    if (action.beforeEpisodeCount == null || action.afterEpisodeCount == null) return undefined;
    return `${action.beforeEpisodeCount} → ${action.afterEpisodeCount} episodes`;
  };

  return (
    <li class="px-4 py-3.5 sm:px-5">
      <div class="flex items-start gap-3">
        <span
          class={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
            isUpdate()
              ? 'bg-amber-500/10 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300'
              : 'bg-sky-500/10 text-sky-600 dark:bg-sky-400/10 dark:text-sky-300'
          }`}
          aria-hidden="true"
        >
          <Show
            when={isUpdate()}
            fallback={
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" class="h-4 w-4">
                <path d="M12 5v14M5 12h14" />
              </svg>
            }
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" class="h-4 w-4">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
          </Show>
        </span>

        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p class="text-sm font-semibold text-slate-900 dark:text-white">{props.action.title}</p>
            <Show when={props.state}>
              <Pill tone={meta().tone}>{meta().label}</Pill>
            </Show>
            <Show when={props.action.addedEpisodes}>
              <Pill tone="sky">+{props.action.addedEpisodes} {props.action.addedEpisodes === 1 ? 'episode' : 'episodes'}</Pill>
            </Show>
            <Show when={props.action.movedTo}>
              <Pill tone="violet">Moved</Pill>
            </Show>
          </div>

          <p class="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {props.action.summary}
            <Show when={episodeDetail()}>
              <span class="text-slate-400 dark:text-slate-500"> · {episodeDetail()}</span>
            </Show>
            <Show when={props.action.details}>
              <span class="text-slate-400 dark:text-slate-500"> · {props.action.details}</span>
            </Show>
          </p>

          <Show when={status() === 'failed' || status() === 'blocked'}>
            <p class="mt-2 rounded-lg bg-rose-500/10 px-3 py-2 text-xs leading-relaxed text-rose-700 dark:bg-rose-400/10 dark:text-rose-300" role="alert">
              {props.state?.error ?? 'This record was not added.'}
            </p>
          </Show>

          <Show when={props.showUri !== false && isDone()}>
            <div class="mt-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <a
                href={pdslsUrl(props.action.uri)}
                target="_blank"
                rel="noopener noreferrer"
                class="min-w-0 truncate font-mono text-[11px] text-sky-600 hover:underline dark:text-sky-400"
                title={props.action.uri}
              >
                {shortCollection(props.action.collection)}/{props.action.rkey}
              </a>
              <CopyButton text={props.action.uri} label="Record link" />
            </div>
          </Show>

          <Show when={props.state && !isDone() && status() !== 'failed' && status() !== 'blocked'}>
            <p class="mt-2 truncate font-mono text-[11px] text-slate-400 dark:text-slate-500" title={props.action.uri}>
              {shortCollection(props.action.collection)}/{props.action.rkey}
            </p>
          </Show>

          <JsonDetails
            record={props.action.record}
            before={isUpdate() ? props.action.before : undefined}
            label={isUpdate() ? 'Before and after JSON' : 'Record JSON'}
          />
        </div>
      </div>
    </li>
  );
}
