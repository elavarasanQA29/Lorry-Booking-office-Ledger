// Regenerates PWA PNG icons from the square SVG sources in /pwa.
// Usage: npm run generate:pwa-icons
// Requires: sharp (devDependency)
import sharp from 'sharp';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pwaDir = join(root, 'pwa');
const publicDir = join(root, 'public');

const jobs = [
  { src: 'icon-source.svg', srcDir: pwaDir, dest: 'pwa-192x192.png', size: 192 },
  { src: 'icon-source.svg', srcDir: pwaDir, dest: 'pwa-512x512.png', size: 512 },
  { src: 'maskable-source.svg', srcDir: pwaDir, dest: 'maskable-icon-512x512.png', size: 512 },
  { src: 'icon-source.svg', srcDir: pwaDir, dest: 'apple-touch-icon.png', size: 180 },
];

for (const { src, srcDir, dest, size } of jobs) {
  await sharp(join(srcDir, src)).resize(size, size).png().toFile(join(publicDir, dest));
  console.log(`✓ ${dest} (${size}x${size})`);
}
