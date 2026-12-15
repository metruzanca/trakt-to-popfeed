import { onMount, type JSX } from 'solid-js';
import { Route, Router } from '@solidjs/router';

import { initAuth } from './lib/atproto/auth';
import { Header } from './components/Header';
import { ToastContainer } from './components/Toast';
import Home from './pages/Home';
import Login from './pages/Login';
import Callback from './pages/Callback';
import About from './pages/About';
import NotFound from './pages/NotFound';

function Root(props: { children?: JSX.Element }) {
  return (
    <div class="flex min-h-screen flex-col bg-[#f4f7fc] text-slate-900 dark:bg-[#060a13] dark:text-slate-100">
      <div class="bg-mesh" aria-hidden="true" />
      <Header />
      <div class="flex-1">{props.children}</div>
      <ToastContainer />
      <footer class="hairline mt-16">
        <div class="mx-auto max-w-6xl space-y-2 px-4 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
          <p>Trakt to Popfeed Importer has no backend and stores no copy of your export. Your records live in your own atproto account.</p>
          <p>
            <a
              href="https://github.com/metruzanca/trakt-to-popfeed"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1.5 font-medium text-sky-600 transition-colors hover:text-sky-700 hover:underline dark:text-sky-400 dark:hover:text-sky-300"
            >
              <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
                <path d="M9 18c-4.51 2-5-2-7-2" />
              </svg>
              View source on GitHub
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  onMount(() => {
    void initAuth();
  });

  return (
    <Router root={Root}>
      <Route path="/" component={Home} />
      <Route path="/login" component={Login} />
      <Route path="/oauth/callback" component={Callback} />
      <Route path="/about" component={About} />
      <Route path="*" component={NotFound} />
    </Router>
  );
}
