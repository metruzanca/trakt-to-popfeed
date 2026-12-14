import { Show } from 'solid-js';
import { A } from '@solidjs/router';

import { authReady, profile } from '../lib/atproto/auth';
import { Eyebrow } from '../components/ui';

export default function Home() {
  return (
    <main class="mx-auto max-w-5xl px-4 py-12">
      <div class="card p-8">
        <Eyebrow label="Trakt to Popfeed" />
        <h1 class="mt-3 text-3xl font-black tracking-tight text-slate-900 dark:text-white">
          Bring your watch history into the Atmosphere.
        </h1>
        <p class="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Upload a Trakt export, review every record that would be written, then import it into your own account.
        </p>
        <div class="mt-6">
          <Show when={authReady()} fallback={<div class="spinner" />}>
            <Show
              when={profile()}
              fallback={
                <A href="/login" class="btn-primary">
                  Sign in to import
                </A>
              }
            >
              {(p) => <p class="text-sm text-slate-600 dark:text-slate-300">Signed in as {p().handle}. Importer UI coming next.</p>}
            </Show>
          </Show>
        </div>
      </div>
    </main>
  );
}
