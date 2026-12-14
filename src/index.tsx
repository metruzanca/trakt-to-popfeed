// @refresh reload
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './index.css';
import { render } from 'solid-js/web';
import 'solid-devtools';

import App from './App';

const root = document.getElementById('root');

if (!(root instanceof HTMLElement)) {
  throw new Error('Root element not found. Check the id attribute in index.html.');
}

render(() => <App />, root);
