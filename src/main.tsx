import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import './index.css';
import { applyFontPreference, loadFontPreference } from './lib/autonomousShield';
import { applyThemeToDocument, DEFAULT_THEME_PRESET } from './lib/themes';

applyThemeToDocument(DEFAULT_THEME_PRESET.colors);
applyFontPreference(loadFontPreference(), false);

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root mount element #root not found.');
}

createRoot(rootEl).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
