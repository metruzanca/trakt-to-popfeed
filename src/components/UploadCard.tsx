import { createSignal, Show } from 'solid-js';

export function UploadCard(props: { handle: string; onFile: (file: File) => void }) {
  const [dragging, setDragging] = createSignal(false);
  let input: HTMLInputElement | undefined;

  const pick = (file: File | undefined) => {
    if (file) props.onFile(file);
  };

  return (
    <div class="card relative overflow-hidden p-5 sm:p-8">
      <div class="pointer-events-none absolute -right-20 -top-24 h-56 w-56 rounded-full bg-sky-500/10 blur-3xl dark:bg-sky-400/[0.07]" />
      <div class="relative">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p class="section-label">Step 1 · Upload</p>
            <h2 class="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white">Choose your Trakt export</h2>
            <p class="mt-1.5 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Request a data export in Trakt (<span class="font-medium">Settings → Account → Data export</span>) and
              upload the ZIP it emails you. It is read right here in your browser.
            </p>
          </div>
          <p class="rounded-full border border-slate-200/70 bg-white/50 px-3 py-1 text-xs text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
            Signed in as <span class="font-semibold text-slate-700 dark:text-slate-200">@{props.handle}</span>
          </p>
        </div>

        <div
          class={`mt-6 rounded-2xl border-2 border-dashed p-6 text-center transition-colors sm:p-10 ${
            dragging()
              ? 'border-sky-500 bg-sky-500/[0.08] dark:border-sky-400 dark:bg-sky-400/[0.08]'
              : 'border-slate-300/80 bg-white/40 hover:border-sky-400 hover:bg-sky-500/[0.03] dark:border-white/15 dark:bg-white/[0.02] dark:hover:border-sky-400/60'
          }`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            setDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            pick(event.dataTransfer?.files?.[0]);
          }}
        >
          <input
            ref={input}
            id="trakt-export-file"
            type="file"
            accept=".zip,application/zip,application/x-zip-compressed"
            class="sr-only"
            onChange={(event) => {
              pick(event.currentTarget.files?.[0]);
              event.currentTarget.value = '';
            }}
          />
          <div class="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-[0_10px_28px_-8px_rgb(37_99_235_/_0.6)]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="h-7 w-7" aria-hidden="true">
              <path d="M12 16V4" />
              <path d="m7 9 5-5 5 5" />
              <path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
            </svg>
          </div>
          <p class="mt-4 text-base font-semibold text-slate-900 dark:text-white">Drop your Trakt ZIP here</p>
          <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">or choose it from your computer</p>
          <button type="button" class="btn-primary mt-5" onClick={() => input?.click()}>
            Choose ZIP file
          </button>
          <p class="mt-4 text-xs text-slate-400 dark:text-slate-500">ZIP only · up to 40 MB · never uploaded to a server</p>
        </div>

        <div class="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
          <span class="inline-flex items-center gap-1.5">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="h-3.5 w-3.5 text-emerald-500" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            Preview before anything changes
          </span>
          <span class="inline-flex items-center gap-1.5">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="h-3.5 w-3.5 text-emerald-500" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            Existing records are skipped, not duplicated
          </span>
          <span class="inline-flex items-center gap-1.5">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="h-3.5 w-3.5 text-emerald-500" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            Saved straight to your atproto account
          </span>
        </div>
      </div>
    </div>
  );
}
