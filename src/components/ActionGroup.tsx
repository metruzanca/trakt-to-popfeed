import { For, Show } from 'solid-js';

import type { ActionState, PlannedAction } from '../lib/import/types';
import { ActionRow } from './ActionRow';

export function ActionGroup(props: {
  group: string;
  actions: PlannedAction[];
  states?: Record<string, ActionState | undefined>;
  description?: string;
  open?: boolean;
}) {
  return (
    <details class="card group overflow-hidden" open={props.open ?? true}>
      <summary class="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 transition-colors hover:bg-slate-500/[0.04] dark:hover:bg-white/[0.03] sm:px-5 [&::-webkit-details-marker]:hidden">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-90" aria-hidden="true">
          <path d="m9 18 6-6-6-6" />
        </svg>
        <div class="min-w-0 flex-1">
          <h3 class="text-sm font-bold text-slate-900 dark:text-white">{props.group}</h3>
          <Show when={props.description}>
            <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{props.description}</p>
          </Show>
        </div>
        <span class="badge bg-slate-500/10 text-slate-600 dark:bg-white/[0.07] dark:text-slate-300">
          {props.actions.length}
        </span>
      </summary>
      <ul class="hairline divide-y divide-slate-200/70 dark:divide-white/[0.06]">
        <For each={props.actions}>
          {(action) => <ActionRow action={action} state={props.states?.[action.id]} />}
        </For>
      </ul>
    </details>
  );
}
