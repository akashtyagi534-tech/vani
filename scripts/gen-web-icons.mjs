// Generates the PWA icons in public/ from the Vani mark. Run: pnpm icons
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pub = resolve(root, 'public');

const mark = `
  <defs>
    <linearGradient id="v" x1="300" y1="310" x2="730" y2="740" gradientUnits="userSpaceOnUse">
      <stop stop-color="#4cc9f0"/><stop offset="0.5" stop-color="#7b61ff"/><stop offset="1" stop-color="#f472b6"/>
    </linearGradient>
    <radialGradient id="halo" cx="0.5" cy="0.5" r="0.5">
      <stop stop-color="#4cc9f0" stop-opacity="0.5"/><stop offset="0.45" stop-color="#7b61ff" stop-opacity="0.26"/><stop offset="1" stop-color="#7b61ff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="ring" x1="160" y1="520" x2="864" y2="520" gradientUnits="userSpaceOnUse">
      <stop stop-color="#4cc9f0" stop-opacity="0"/><stop offset="0.3" stop-color="#4cc9f0" stop-opacity="0.75"/>
      <stop offset="0.7" stop-color="#c084fc" stop-opacity="0.75"/><stop offset="1" stop-color="#f472b6" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <circle cx="512" cy="512" r="400" fill="url(#halo)"/>
  <ellipse cx="512" cy="512" rx="372" ry="138" fill="none" stroke="url(#ring)" stroke-width="14" transform="rotate(-24 512 512)"/>
  <ellipse cx="512" cy="512" rx="330" ry="118" fill="none" stroke="url(#ring)" stroke-width="8" opacity="0.55" transform="rotate(26 512 512)"/>
  <path d="M318 350 L512 748 L706 350" stroke="url(#v)" stroke-width="92" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="512" cy="246" r="38" fill="#4cc9f0"/>
  <circle cx="512" cy="246" r="62" stroke="#4cc9f0" stroke-opacity="0.4" stroke-width="10"/>
  <path d="M420 252 Q512 138 604 252" stroke="#7dd3fc" stroke-opacity="0.75" stroke-width="20" stroke-linecap="round"/>
  <circle cx="262" cy="380" r="16" fill="#f472b6"/>
  <circle cx="768" cy="668" r="14" fill="#4cc9f0"/>
  <circle cx="700" cy="270" r="9" fill="#c084fc"/>
`;

function roundedIcon(size, radius) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1024" y2="1024" gradientUnits="userSpaceOnUse">
        <stop stop-color="#0f1729"/><stop offset="1" stop-color="#1b1235"/>
      </linearGradient>
    </defs>
    <rect width="1024" height="1024" rx="${radius}" fill="url(#bg)"/>
    ${roundedRectStroke(radius)}
    ${mark}
  </svg>`;
}

function roundedRectStroke(radius) {
  return `<rect x="10" y="10" width="1004" height="1004" rx="${Math.max(0, radius - 10)}" fill="none" stroke="#4cc9f0" stroke-opacity="0.35" stroke-width="18"/>`;
}

function maskableIcon() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1024" y2="1024" gradientUnits="userSpaceOnUse">
        <stop stop-color="#0f1729"/><stop offset="1" stop-color="#1b1235"/>
      </linearGradient>
    </defs>
    <rect width="1024" height="1024" fill="url(#bg)"/>
    <g transform="translate(512 512) scale(0.74) translate(-512 -512)">${mark}</g>
  </svg>`;
}

async function write(name, svg, size) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(resolve(pub, name));
  console.log('wrote', name);
}

await write('icon-192.png', roundedIcon(1024, 190), 192);
await write('icon-512.png', roundedIcon(1024, 190), 512);
await write('icon-maskable-512.png', maskableIcon(), 512);
await write('apple-touch-icon.png', roundedIcon(1024, 0), 180);
