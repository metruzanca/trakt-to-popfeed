import { A } from '@solidjs/router';

export default function NotFound() {
  return (
    <main class="mx-auto max-w-md px-4 py-24 text-center">
      <div class="card p-8">
        <p class="text-5xl font-black text-gradient">404</p>
        <h1 class="mt-2 text-xl font-bold text-slate-900 dark:text-white">This page does not exist</h1>
        <A href="/" class="btn-primary mt-5">
          Back to the importer
        </A>
      </div>
    </main>
  );
}
