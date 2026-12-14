import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { clipPlayer } from './audio/ClipPlayer';
import { wantsReducedMotion } from './game/settings';
import { getSettings, subscribeSettings } from './settingsStore';
// Self-hosted fonts (SIL Open Font License): Cinzel for display, EB Garamond for text.
import '@fontsource-variable/cinzel/wght.css';
import '@fontsource-variable/eb-garamond/wght.css';
import '@fontsource-variable/eb-garamond/wght-italic.css';
import './theme/tokens.css';
import './theme/base.css';

// Keep the page's motion preference and the audio volume in step with the settings.
// Reduced motion follows the device until the player picks a side in Settings.
const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
function syncSettings() {
  const settings = getSettings();
  const reduce = wantsReducedMotion(settings, systemMotion.matches);
  document.documentElement.dataset.motion = reduce ? 'reduce' : 'full';
  clipPlayer.setVolume(settings.volume);
}
syncSettings();
subscribeSettings(syncSettings);
systemMotion.addEventListener('change', syncSettings);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
