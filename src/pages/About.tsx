import { Eyebrow } from '../components/ui';

export default function About() {
  return (
    <main class="mx-auto max-w-3xl px-4 py-12">
      <div class="card p-8">
        <Eyebrow label="About" />
        <h1 class="mt-3 text-3xl font-black tracking-tight text-slate-900 dark:text-white">How the importer works</h1>
        <p class="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          This is a static single-page app. Your Trakt export is read in your browser and never uploaded anywhere. When
          you approve a dry run, the app writes Popfeed records directly to your own atproto personal data server.
        </p>
      </div>
    </main>
  );
}
