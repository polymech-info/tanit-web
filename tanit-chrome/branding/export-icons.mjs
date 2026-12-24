import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const branding = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(branding, "../../..");
const logo = path.join(root, "src/res/logo_512.png");
const listing = path.join(root, "releases/web-docs/chrome/store");
await mkdir(listing, { recursive: true });

// The master already has a transparent surround and transparent interior.
await sharp(logo).png().toFile(path.join(branding, "icon-source.png"));
for (const size of [16, 32, 48, 128]) {
  await sharp(logo).resize(size, size).png().toFile(path.join(branding, `icon-${size}.png`));
}

for (const [width, height, size, font] of [[440, 280, 124, 36], [1400, 560, 268, 80]]) {
  const mark = await sharp(logo).resize(size, size).png().toBuffer();
  const art = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs><linearGradient id="bg" x2="1" y2="1">
      <stop stop-color="#101e38"/><stop offset=".55" stop-color="#15122c"/><stop offset="1" stop-color="#321739"/>
    </linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>
    <text x="50%" y="79%" text-anchor="middle" font-family="Segoe UI, sans-serif"
      font-weight="bold" font-size="${font}" fill="white">Tanit Chat</text>
  </svg>`);
  const tile = await sharp(art).composite([
    { input: mark, left: (width - size) / 2, top: Math.round(height * 0.36 - size / 2) },
  ]).png().toBuffer();
  await sharp(tile).removeAlpha().png().toFile(path.join(listing, `promo-${width}x${height}.png`));
}
