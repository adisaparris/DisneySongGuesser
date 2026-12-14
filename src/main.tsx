import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { clipPlayer } from './audio/ClipPlayer';
import { wantsReducedMotion } from './game/settings';
import { getSettings, subscribeSettings } from './settingsStore';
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
