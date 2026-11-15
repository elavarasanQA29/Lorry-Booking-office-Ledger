import { mergeConfig } from 'vite';
import base from '../vite.config';

// The app's own Vite config, with its own dependency cache so this second dev server
// never fights the first one over node_modules/.vite while both start up
export default mergeConfig(base, {
  cacheDir: 'node_modules/.vite-playwright-sync',
});
