import { createSignal, Show } from 'solid-js';

import { showToast } from './Toast';

export function CopyButton(props: { text: string; label?: string; class?: string }) {
  const [copied, setCopied] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  const copy = async (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(props.text);
      setCopied(true);
      showToast(props.label ? `${props.label} copied` : 'Copied');
      clearTimeout(timer);
      timer = setTimeout(() => setCopied(false), 1600);
    } catch {
      showToast('Could not copy to the clipboard', 'error');
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      class={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 transition-colors hover:bg-slate-500/10 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-slate-100 ${props.class ?? ''}`}
      title="Copy"
    >
      <Show
        when={copied()}
        fallback={
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="h-3.5 w-3.5" aria-hidden="true">
            <rect x="9" y="9" width="13" height="13" rx="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
        }
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="h-3.5 w-3.5 text-emerald-500" aria-hidden="true">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </Show>
      {copied() ? 'Copied' : 'Copy'}
    </button>
  );
}

/**
 * Collapsible JSON preview. Native <details> keeps keyboard and screen-reader
 * behavior for free.
 */
export function JsonDetails(props: { record: unknown; label?: string; before?: unknown }) {
  const text = () => JSON.stringify(props.record, null, 2);
  const beforeText = () => (props.before === undefined ? '' : JSON.stringify(props.before, null, 2));
  return (
    <details class="group mt-2 rounded-xl border border-slate-200/70 bg-slate-50/60 dark:border-white/10 dark:bg-white/[0.025]">
      <summary class="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-500 transition-colors hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 [&::-webkit-details-marker]:hidden">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="h-3.5 w-3.5 transition-transform group-open:rotate-90" aria-hidden="true">
          <path d="m9 18 6-6-6-6" />
        </svg>
        {props.label ?? 'Record JSON'}
      </summary>
      <div class="space-y-3 border-t border-slate-200/70 p-3 dark:border-white/10">
        <div>
          <div class="mb-1.5 flex items-center justify-between gap-2">
            <span class="section-label">{props.before === undefined ? 'Record' : 'After'}</span>
            <CopyButton text={text()} label="JSON" />
          </div>
          <pre class="max-h-80 overflow-auto rounded-lg bg-slate-900/[0.04] p-3 font-mono text-[11px] leading-relaxed text-slate-700 dark:bg-black/30 dark:text-slate-200">
            {text()}
          </pre>
        </div>
        <Show when={props.before !== undefined}>
          <div>
            <div class="mb-1.5 flex items-center justify-between gap-2">
              <span class="section-label">Before</span>
              <CopyButton text={beforeText()} label="JSON" />
            </div>
            <pre class="max-h-64 overflow-auto rounded-lg bg-slate-900/[0.04] p-3 font-mono text-[11px] leading-relaxed text-slate-700 dark:bg-black/30 dark:text-slate-200">
              {beforeText()}
            </pre>
          </div>
        </Show>
      </div>
    </details>
  );
}
