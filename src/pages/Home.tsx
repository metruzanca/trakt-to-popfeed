import { createEffect, createSignal, For, Show } from 'solid-js';
import { A } from '@solidjs/router';
import { createStore, reconcile } from 'solid-js/store';

import {
  agent,
  authReady,
  profile,
  type SessionProfile,
} from '../lib/atproto/auth';
import { authedClient, createImportApi, loadExistingState } from '../lib/atproto/records';
import { DryRun } from '../components/DryRun';
import { Results } from '../components/Results';
import { Eyebrow } from '../components/ui';
import { UploadCard } from '../components/UploadCard';
import { executePlan, type ExecutionResult } from '../lib/import/execute';
import { buildImportPlan } from '../lib/import/plan';
import type { ActionState, ImportPlan } from '../lib/import/types';
import { normalizeTrakt } from '../lib/trakt/normalize';
import { readTraktZip } from '../lib/trakt/readZip';

type Phase = 'idle' | 'working' | 'planned' | 'importing' | 'done';

const STEP_LABELS = ['Upload', 'Preview', 'Import', 'Done'];

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function friendlyError(error: unknown): string {
  if (error instanceof Error && error.message) {
    if (/failed to fetch|networkerror|load failed/i.test(error.message)) {
      return 'Could not reach your atproto account. Check your connection and try again.';
    }
    return error.message;
  }
  return 'Something went wrong. Please try again.';
}

function Hero(props: { compact?: boolean }) {
  return (
    <section class={`relative ${props.compact ? 'pb-7 pt-8 sm:pt-10' : 'pb-10 pt-12 sm:pb-14 sm:pt-16'}`}>
      <div class="max-w-3xl">
        <Eyebrow label="Trakt → atproto → Popfeed" />
        <h1
          class={`mt-3 font-black tracking-tight text-slate-900 dark:text-white ${
            props.compact ? 'text-3xl sm:text-4xl' : 'text-4xl leading-[1.05] sm:text-6xl'
          }`}
        >
          Trakt to <span class="text-gradient">Popfeed</span> Importer
        </h1>
        <p class={`mt-4 leading-relaxed text-slate-600 dark:text-slate-300 ${props.compact ? 'max-w-2xl text-sm' : 'max-w-2xl text-base sm:text-lg'}`}>
          Upload your Trakt export, preview everything that will be added or updated in Popfeed, then approve it.
          Your watch history goes straight into your own atproto account.
        </p>
      </div>
    </section>
  );
}

function Stepper(props: { phase: Phase }) {
  const active = () => {
    switch (props.phase) {
      case 'idle':
      case 'working':
        return 0;
      case 'planned':
        return 1;
      case 'importing':
        return 2;
      case 'done':
        return 3;
    }
  };
  return (
    <ol class="mb-6 grid grid-cols-4 gap-2 sm:gap-3" aria-label="Import progress">
      <For each={STEP_LABELS}>
        {(label, index) => {
          const state = () => (index() < active() ? 'done' : index() === active() ? 'current' : 'todo');
          return (
            <li
              class={`flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 transition-colors ${
                state() === 'current'
                  ? 'border-sky-500/40 bg-sky-500/[0.08] dark:border-sky-400/30 dark:bg-sky-400/[0.07]'
                  : state() === 'done'
                    ? 'border-emerald-500/20 bg-emerald-500/[0.05] dark:border-emerald-400/15 dark:bg-emerald-400/[0.05]'
                    : 'border-slate-200/70 bg-white/40 dark:border-white/10 dark:bg-white/[0.025]'
              }`}
              aria-current={state() === 'current' ? 'step' : undefined}
            >
              <span
                class={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  state() === 'current'
                    ? 'bg-gradient-to-br from-sky-500 to-blue-600 text-white'
                    : state() === 'done'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                      : 'bg-slate-500/10 text-slate-500 dark:bg-white/[0.07] dark:text-slate-400'
                }`}
              >
                <Show when={state() === 'done'} fallback={index() + 1}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" class="h-3 w-3" aria-hidden="true">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                </Show>
              </span>
              <span
                class={`truncate text-xs font-semibold sm:text-sm ${
                  state() === 'todo' ? 'text-slate-400 dark:text-slate-500' : 'text-slate-800 dark:text-slate-100'
                }`}
              >
                {label}
              </span>
            </li>
          );
        }}
      </For>
    </ol>
  );
}

function LoggedOutLanding() {
  return (
    <main class="mx-auto max-w-5xl px-4 pb-8">
      <Hero />
      <div class="flex flex-wrap items-center gap-3">
        <A href="/login" class="btn-primary px-5 py-3 text-base">
          Sign in with atproto
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" class="h-4 w-4" aria-hidden="true">
            <path d="M5 12h14" />
            <path d="m13 6 6 6-6 6" />
          </svg>
        </A>
        <A href="/about" class="btn-secondary px-5 py-3 text-base">
          How it works
        </A>
      </div>

      <div class="mt-10 grid gap-4 md:grid-cols-3">
        <div class="card p-5">
          <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:bg-sky-400/10 dark:text-sky-300">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="h-4.5 w-4.5" aria-hidden="true">
              <path d="M12 16V4" />
              <path d="m7 9 5-5 5 5" />
              <path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
            </svg>
          </span>
          <h2 class="mt-4 text-base font-bold text-slate-900 dark:text-white">Upload your Trakt ZIP</h2>
          <p class="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Watched movies and shows, episode history, ratings, comments, watchlists, and favorites are read locally in
            your browser. The file never leaves your device.
          </p>
        </div>
        <div class="card p-5">
          <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="h-4.5 w-4.5" aria-hidden="true">
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </span>
          <h2 class="mt-4 text-base font-bold text-slate-900 dark:text-white">Preview before importing</h2>
          <p class="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            See everything that will be added or updated before anything changes. Existing items in your Popfeed
            library are recognized automatically, missing episodes are filled in without removing any, and duplicates
            are skipped.
          </p>
        </div>
        <div class="card p-5">
          <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-400/10 dark:text-emerald-300">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="h-4.5 w-4.5" aria-hidden="true">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
          </span>
          <h2 class="mt-4 text-base font-bold text-slate-900 dark:text-white">Approve, then it's yours</h2>
          <p class="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Everything goes straight into your own atproto account after you approve. No backend, no tracking, no
            deletes, and only the permissions needed for Popfeed.
          </p>
        </div>
      </div>
    </main>
  );
}

function SignedInImporter(props: { session: SessionProfile }) {
  const [phase, setPhase] = createSignal<Phase>('idle');
  const [plan, setPlan] = createSignal<ImportPlan | null>(null);
  const [states, setStates] = createStore<Record<string, ActionState | undefined>>({});
  const [result, setResult] = createSignal<ExecutionResult | null>(null);
  const [error, setError] = createSignal('');
  const [busyLabel, setBusyLabel] = createSignal('');
  const [fileName, setFileName] = createSignal('');
  const [retrying, setRetrying] = createSignal(false);

  function resetImport() {
    setPhase('idle');
    setPlan(null);
    setStates(reconcile({}, { merge: false }));
    setResult(null);
    setError('');
    setBusyLabel('');
    setFileName('');
    setRetrying(false);
  }

  // Signing out (or switching accounts) drops the in-memory plan and export.
  createEffect(() => {
    const did = profile()?.did;
    if (!did) resetImport();
  });

  function initializeStates(nextPlan: ImportPlan) {
    const initial: Record<string, ActionState> = {};
    for (const action of nextPlan.actions) initial[action.id] = { status: 'planned' };
    setStates(reconcile(initial, { merge: false }));
  }

  async function handleFile(file: File) {
    setError('');
    setResult(null);
    setPlan(null);
    setRetrying(false);

    if (!file.name.toLowerCase().endsWith('.zip')) {
      setPhase('idle');
      setError('Choose the .zip file that Trakt sends you.');
      return;
    }

    setFileName(file.name);
    setPhase('working');
    setBusyLabel(`Reading ${file.name}…`);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const read = readTraktZip(bytes);
      const exported = normalizeTrakt(read);

      const currentAgent = agent();
      if (!currentAgent) throw new Error('Your session ended. Sign in again, then upload the export.');
      setBusyLabel('Reading your Popfeed library…');
      const client = authedClient(currentAgent);
      const existing = await loadExistingState(client, currentAgent.sub);

      setBusyLabel('Putting together your preview…');
      const nextPlan = buildImportPlan(exported, existing, {
        did: currentAgent.sub,
        handle: props.session.handle,
      });
      initializeStates(nextPlan);
      setPlan(nextPlan);
      setPhase('planned');
      scrollToTop();
    } catch (err) {
      console.error(err);
      setError(friendlyError(err));
      setPhase('idle');
    }
  }

  async function approveImport() {
    const currentPlan = plan();
    const currentAgent = agent();
    if (!currentPlan || currentAgent == null) {
      setError('Your session ended. Sign in again, then upload the export.');
      return;
    }
    setError('');
    setResult(null);
    setPhase('importing');
    scrollToTop();
    const client = authedClient(currentAgent);
    try {
      const execution = await executePlan(currentPlan, createImportApi(client, currentAgent.sub), {
        onState: (id, state) => setStates(id, state),
      });
      setResult(execution);
    } catch (err) {
      console.error(err);
      const message = friendlyError(err);
      for (const action of currentPlan.actions) {
        if (states[action.id]?.status === 'planned') setStates(action.id, { status: 'failed', error: message });
      }
      setResult({ aborted: false, attempted: 0 });
    }
    setPhase('done');
    scrollToTop();
  }

  async function retryFailed(ids: string[]) {
    const currentPlan = plan();
    const currentAgent = agent();
    if (!currentPlan || currentAgent == null || ids.length === 0) {
      setError('Your session ended. Sign in again, then retry.');
      return;
    }
    setRetrying(true);
    const client = authedClient(currentAgent);
    try {
      const execution = await executePlan(currentPlan, createImportApi(client, currentAgent.sub), {
        actionIds: new Set(ids),
        onState: (id, state) => setStates(id, state),
      });
      setResult(execution);
    } catch (err) {
      console.error(err);
      const message = friendlyError(err);
      // Keep the failed/blocked state visible if the run stopped outside a
      // normal batch response.
      for (const id of ids) {
        const status = states[id]?.status;
        if (status !== 'created' && status !== 'updated') setStates(id, { status: 'failed', error: message });
      }
    } finally {
      setRetrying(false);
    }
  }

  return (
    <main class="mx-auto max-w-5xl px-4 pb-8">
      <Hero compact />
      <Stepper phase={phase()} />

      <Show when={phase() === 'idle'}>
        <Show when={error()}>
          <div class="mb-4 rounded-2xl border border-rose-500/25 bg-rose-500/[0.07] p-4 dark:border-rose-400/20 dark:bg-rose-400/[0.06]" role="alert">
            <p class="text-sm font-semibold text-rose-800 dark:text-rose-200">Could not prepare your preview</p>
            <p class="mt-1 text-sm leading-relaxed text-rose-700/90 dark:text-rose-300/90">{error()}</p>
          </div>
        </Show>
        <UploadCard handle={props.session.handle} onFile={handleFile} />
      </Show>

      <Show when={phase() === 'working'}>
        <div class="card p-10 text-center" aria-live="polite">
          <div class="spinner h-10 w-10" />
          <p class="mt-5 text-base font-semibold text-slate-900 dark:text-white">{busyLabel()}</p>
          <p class="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-500 dark:text-slate-400">
            Nothing has been changed yet. Reading your current Popfeed library is the last step before your preview
            appears.
          </p>
        </div>
      </Show>

      <Show when={(phase() === 'planned' || phase() === 'importing') && plan()}>
        {(currentPlan) => (
          <DryRun
            plan={currentPlan()}
            states={states}
            importing={phase() === 'importing'}
            onApprove={approveImport}
            onReset={resetImport}
          />
        )}
      </Show>

      <Show when={phase() === 'done' && plan()}>
        {(currentPlan) => (
          <Results
            plan={currentPlan()}
            states={states}
            result={result()}
            retrying={retrying()}
            onRetry={retryFailed}
            onReset={resetImport}
          />
        )}
      </Show>

      <Show when={phase() === 'idle' && !error()}>
        <p class="mt-4 text-center text-xs text-slate-400 dark:text-slate-500">
          Your Popfeed library is checked so nothing gets duplicated. The export file itself is never uploaded or stored.
        </p>
      </Show>
    </main>
  );
}

export default function Home() {
  return (
    <Show
      when={authReady()}
      fallback={
        <main class="mx-auto max-w-md px-4 py-24 text-center">
          <div class="card p-10">
            <div class="spinner mx-auto" />
            <p class="mt-4 text-sm text-slate-600 dark:text-slate-300">Checking your session…</p>
          </div>
        </main>
      }
    >
      <Show when={profile()} fallback={<LoggedOutLanding />}>
        {(session) => <SignedInImporter session={session()} />}
      </Show>
    </Show>
  );
}
