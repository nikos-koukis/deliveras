import '@fontsource-variable/commissioner/wght.css';
import '@fontsource/sofia-sans-extra-condensed/800.css';
import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { measureScreen } from './game/screen-rate.ts';

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');

measureScreen();
createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
