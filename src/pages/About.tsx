import { For } from 'solid-js';
import { A } from '@solidjs/router';

import { Eyebrow } from '../components/ui';

const MAPPING = [
  ['Watched movies', 'List items in Watched Movies, dated from the last watch'],
  ['Watched shows + history', 'One list item per show with deduplicated watchedEpisodes, split between Watched Shows and Currently Watching Shows. Shows without a log or review get a historical social.popfeed.feed.log so Popfeed counts them as watched.'],
  ['Watchlist', 'List items in Movie Watchlist and Show Watchlist'],
  ['Ratings', 'Popfeed review records with the 1–10 Trakt rating'],
  ['Comments', 'Merged into the review for that work, or created as a Popfeed note when there is no rating'],
  ['Favorites', 'List items in a plain Favorites list'],
];

const EXCLUDED = [
  'Collection ownership (Trakt collection means owned media, not watched media)',
  'Likes, follows, friends, and other Trakt social graph data',
  'Playback progress and private Trakt notes',
  'Custom Trakt lists',
  'Rewatch counts and individual watch timestamps beyond the latest watch',
];

export default function About() {
  return (
    <main class="mx-auto max-w-4xl px-4 pb-8">
      <section class="pb-8 pt-10 sm:pt-14">
        <Eyebrow label="About" />
        <h1 class="mt-3 text-4xl font-black tracking-tight text-slate-900 dark:text-white sm:text-5xl">
          How the <span class="text-gradient">Trakt to Popfeed</span> importer works.
        </h1>
        <p class="mt-4 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
          Trakt to Popfeed Importer is a static single-page app that turns a Trakt data export into Popfeed records in
          your own atproto account. It has no backend, no database, and no analytics.
        </p>
      </section>

      <div class="space-y-4">
        <section class="card p-6">
          <h2 class="text-lg font-bold text-slate-900 dark:text-white">The export stays in your browser</h2>
          <p class="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Your Trakt ZIP is unzipped and parsed entirely in this tab. The file is never uploaded to the importer or to
            any third party. Before a preview is shown, the app reads your existing Popfeed records from your PDS so it
            can skip duplicates and merge newly watched episodes. Only when you approve does it send write requests to
            your PDS.
          </p>
        </section>

        <section class="card p-6">
          <h2 class="text-lg font-bold text-slate-900 dark:text-white">What gets added</h2>
          <p class="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            Everything is a Popfeed record in the <code class="font-mono text-xs">social.popfeed.feed.*</code> namespace.
          </p>
          <ul class="mt-4 divide-y divide-slate-200/70 dark:divide-white/[0.06]">
            <For each={MAPPING}>
              {([source, target]) => (
                <li class="grid gap-1 py-3 sm:grid-cols-[minmax(0,11rem)_1fr] sm:gap-4">
                  <span class="text-sm font-semibold text-slate-900 dark:text-white">{source}</span>
                  <span class="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{target}</span>
                </li>
              )}
            </For>
          </ul>
        </section>

        <div class="grid gap-4 md:grid-cols-2">
          <section class="card p-6">
            <h2 class="text-lg font-bold text-slate-900 dark:text-white">Existing records are respected</h2>
            <ul class="mt-3 space-y-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <li class="flex gap-2.5">
                <span class="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500" />
                <span>Lists are reused by Popfeed's list slug, then by name. Existing lists are never edited.</span>
              </li>
              <li class="flex gap-2.5">
                <span class="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500" />
                <span>
                  List items, reviews, and notes are matched by TMDb and IMDb identifiers, not by title. Existing item
                  titles and artwork are preserved.
                </span>
              </li>
              <li class="flex gap-2.5">
                <span class="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500" />
                <span>
                  Shows already in your library only get missing episodes added. Existing episodes are kept even when
                  the Trakt export is older, and an episode merge never removes anything.
                </span>
              </li>
              <li class="flex gap-2.5">
                <span class="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500" />
                <span>
                  Updates compare-and-swap against the record version shown in the preview. If you edit that item in
                  Popfeed first, the update fails instead of overwriting your change.
                </span>
              </li>
            </ul>
          </section>

          <section class="card p-6">
            <h2 class="text-lg font-bold text-slate-900 dark:text-white">What is left out</h2>
            <p class="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              These are listed in the preview under "Not imported" with counts, so nothing disappears silently.
            </p>
            <ul class="mt-3 space-y-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <For each={EXCLUDED}>
                {(item) => (
                  <li class="flex gap-2.5">
                    <span class="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                    <span>{item}</span>
                  </li>
                )}
              </For>
            </ul>
          </section>
        </div>

        <section class="card p-6">
          <h2 class="text-lg font-bold text-slate-900 dark:text-white">Permissions and privacy</h2>
          <div class="mt-3 grid gap-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300 md:grid-cols-2">
            <div>
              <p class="font-semibold text-slate-900 dark:text-white">OAuth scope</p>
              <p class="mt-1">
                The importer requests <code class="font-mono text-xs">atproto</code> plus permission to create{' '}
                <code class="font-mono text-xs">list</code>, <code class="font-mono text-xs">log</code>,{' '}
                <code class="font-mono text-xs">review</code>, and <code class="font-mono text-xs">note</code> records,
                and to create and update <code class="font-mono text-xs">listItem</code> records. It cannot delete
                records, upload blobs, or post to Bluesky.
              </p>
            </div>
            <div>
              <p class="font-semibold text-slate-900 dark:text-white">Historical logs, not new activity</p>
              <p class="mt-1">
                Popfeed counts a show as watched when it has a log or review, even while it still sits in Currently
                Watching Shows. Shows that lack both get a{' '}
                <code class="font-mono text-xs">social.popfeed.feed.log</code> marked{' '}
                <code class="font-mono text-xs">historical: true</code>, dated from the last Trakt watch. That backfills
                the diary without emitting new feed activity. Shows already covered by a log or review are skipped.
              </p>
            </div>
            <div>
              <p class="font-semibold text-slate-900 dark:text-white">What the network sees</p>
              <p class="mt-1">
                Your handle is resolved with Bluesky's public API, and your profile is fetched from the same public
                AppView. Your OAuth session stays in this browser's IndexedDB. Write requests go directly to your PDS.
              </p>
            </div>
            <div>
              <p class="font-semibold text-slate-900 dark:text-white">No undo button</p>
              <p class="mt-1">
                Records written to your PDS are public atproto data. The importer cannot delete them; manage or remove
                them with a PDS tool such as pdsls if you change your mind.
              </p>
            </div>
          </div>
        </section>
      </div>

      <div class="mt-6 flex justify-center">
        <A href="/" class="btn-primary">
          Back to the importer
        </A>
      </div>
    </main>
  );
}
