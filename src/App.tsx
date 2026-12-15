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
        <div class="mx-auto max-w-6xl space-y-1.5 px-4 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
          <p>Trakt to Popfeed Importer has no backend and stores no copy of your export. Your records live in your own atproto account.</p>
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
