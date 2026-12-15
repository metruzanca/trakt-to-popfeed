import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js';
import { A } from '@solidjs/router';
import { isHandle } from '@atcute/lexicons/syntax';

import { authReady, profile, searchActors, signIn } from '../lib/atproto/auth';
import { Eyebrow, Field, TextInput } from '../components/ui';

interface Suggestion {
  handle: string;
  displayName: string | null;
  avatar: string | null;
}

export default function Login() {
  const [handle, setHandle] = createSignal('');
  const [error, setError] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  const [suggestions, setSuggestions] = createSignal<Suggestion[]>([]);
  const [activeIndex, setActiveIndex] = createSignal(-1);
  const [focused, setFocused] = createSignal(false);
  const [selected, setSelected] = createSignal<Suggestion | null>(null);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let seq = 0;
  let suppressNextSearch = false;

  const open = () => focused() && suggestions().length > 0;

  createEffect(() => {
    const query = handle().trim();
    if (timer) clearTimeout(timer);
    setActiveIndex(-1);
    if (suppressNextSearch) {
      suppressNextSearch = false;
      setSuggestions([]);
      return;
    }
    if (query.length < 3 || selected()) {
      setSuggestions([]);
      return;
    }
    timer = setTimeout(async () => {
      const current = ++seq;
      const results = await searchActors(query);
      if (current === seq && !selected()) setSuggestions(results);
    }, 250);
  });

  onCleanup(() => {
    if (timer) clearTimeout(timer);
  });

  const select = (suggestion: Suggestion) => {
    suppressNextSearch = true;
    setSelected(suggestion);
    setHandle(suggestion.handle);
    setSuggestions([]);
    setActiveIndex(-1);
    setError('');
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const list = suggestions();
    if (list.length === 0 || !focused()) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % list.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => (index <= 0 ? list.length - 1 : index - 1));
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setSuggestions([]);
      setActiveIndex(-1);
    } else if (event.key === 'Enter') {
      const index = activeIndex();
      const item = index >= 0 ? list[index] : undefined;
      if (item) {
        event.preventDefault();
        select(item);
      }
    }
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const value = handle().trim().toLowerCase();
    if (!isHandle(value)) {
      setError('That does not look like a valid handle. Try e.g. alice.bsky.social');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await signIn(value);
    } catch (err) {
      console.error(err);
      setError('Could not start sign-in. Check your connection and try again.');
      setBusy(false);
    }
  };

  return (
    <main class="mx-auto max-w-md px-4 py-16">
      <Show
        when={authReady()}
        fallback={
          <div class="card p-10 text-center">
            <div class="spinner mx-auto" />
          </div>
        }
      >
        <Show
          when={!profile()}
          fallback={
            <div class="card p-8 text-center">
              <p class="text-sm text-slate-600 dark:text-slate-300">
                You're signed in as{' '}
                <span class="font-semibold text-slate-900 dark:text-white">{profile()!.handle}</span>.
              </p>
              <A href="/" class="btn-primary mt-5">
                Open Trakt to Popfeed Importer
              </A>
            </div>
          }
        >
          <Show
            when={!busy()}
            fallback={
              <div class="card p-10 text-center">
                <div class="spinner mx-auto" />
                <p class="mt-4 text-sm text-slate-600 dark:text-slate-300">
                  Continuing as <span class="font-mono">{handle().trim() || 'you'}</span>…
                </p>
              </div>
            }
          >
            <div class="card relative overflow-hidden p-8">
              <div class="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-sky-500/15 blur-3xl dark:bg-sky-400/10" />
              <div class="pointer-events-none absolute -bottom-20 -left-16 h-44 w-44 rounded-full bg-blue-600/10 blur-3xl dark:bg-blue-500/10" />
              <div class="relative">
                <Eyebrow label="atproto OAuth" />
                <h1 class="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Sign in with atproto</h1>
                <p class="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Enter your handle (e.g. <span class="font-mono">alice.bsky.social</span>). You'll authorize the Trakt
                  to Popfeed importer at your own provider. It asks only for permission to create and update Popfeed
                  records: no posts, no deletes, no access to anything else.
                </p>
                <form class="mt-6 space-y-4" onSubmit={submit}>
                  <Field label="Handle">
                    <div class="relative">
                      <Show when={selected()?.avatar}>
                        <img
                          src={selected()!.avatar ?? undefined}
                          alt=""
                          class="pointer-events-none absolute left-2 top-1/2 z-10 h-6 w-6 -translate-y-1/2 rounded-full bg-slate-200 dark:bg-slate-700"
                          referrerPolicy="no-referrer"
                        />
                      </Show>
                      <TextInput
                        placeholder="alice.bsky.social"
                        autocomplete="username"
                        autocapitalize="none"
                        spellcheck={false}
                        class={selected() ? 'pl-10' : undefined}
                        value={handle()}
                        onInput={(event) => {
                          setSelected(null);
                          setHandle(event.currentTarget.value);
                        }}
                        onFocus={() => setFocused(true)}
                        onBlur={() => setFocused(false)}
                        onKeyDown={onKeyDown}
                      />
                      <Show when={open()}>
                        <ul
                          class="absolute z-20 mt-1.5 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200/80 bg-white/95 p-1 shadow-lg backdrop-blur-xl dark:border-white/10 dark:bg-[#0a1120]/95"
                          role="listbox"
                        >
                          <For each={suggestions()}>
                            {(suggestion, index) => (
                              <li
                                role="option"
                                aria-selected={activeIndex() === index()}
                                onMouseDown={(event) => event.preventDefault()}
                                onMouseEnter={() => setActiveIndex(index())}
                                onClick={() => select(suggestion)}
                                class={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${
                                  activeIndex() === index()
                                    ? 'bg-sky-500/10 dark:bg-sky-500/15'
                                    : 'hover:bg-slate-500/10 dark:hover:bg-white/[0.06]'
                                }`}
                              >
                                <Show when={suggestion.avatar}>
                                  <img
                                    src={suggestion.avatar ?? undefined}
                                    alt=""
                                    class="h-7 w-7 rounded-full bg-slate-200 dark:bg-slate-700"
                                    referrerPolicy="no-referrer"
                                  />
                                </Show>
                                <div class="min-w-0">
                                  <p class="truncate text-sm font-semibold text-slate-900 dark:text-white">{suggestion.handle}</p>
                                  <Show when={suggestion.displayName}>
                                    <p class="truncate text-xs text-slate-500 dark:text-slate-400">{suggestion.displayName}</p>
                                  </Show>
                                </div>
                              </li>
                            )}
                          </For>
                        </ul>
                      </Show>
                    </div>
                  </Field>
                  <Show when={error()}>
                    <p class="text-sm text-red-600 dark:text-red-400" role="alert">
                      {error()}
                    </p>
                  </Show>
                  <button type="submit" disabled={busy()} class="btn-primary w-full py-3">
                    Continue
                  </button>
                </form>
              </div>
            </div>
          </Show>
        </Show>
      </Show>
    </main>
  );
}
