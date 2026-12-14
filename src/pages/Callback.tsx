import { createSignal, onMount, Show } from 'solid-js';
import { useNavigate } from '@solidjs/router';

import { finalizeOAuthCallback } from '../lib/atproto/auth';

export default function Callback() {
  const navigate = useNavigate();
  const [error, setError] = createSignal('');

  onMount(async () => {
    try {
      await finalizeOAuthCallback();
      navigate('/', { replace: true });
    } catch (err) {
      console.error(err);
      setError('Sign-in failed. The authorization may have expired, so please try again.');
    }
  });

  return (
    <main class="mx-auto max-w-md px-4 py-24 text-center">
      <Show
        when={error()}
        fallback={
          <div class="card p-10">
            <div class="spinner h-10 w-10" />
            <p class="mt-4 text-sm text-slate-600 dark:text-slate-300">Completing sign-in…</p>
          </div>
        }
      >
        <div class="card p-8">
          <p class="text-sm text-red-600 dark:text-red-400">{error()}</p>
          <a href="/login" class="btn-primary mt-5">
            Try again
          </a>
        </div>
      </Show>
    </main>
  );
}
