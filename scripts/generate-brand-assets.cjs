// Export approved artwork: node scripts/generate-brand-assets.cjs
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const nextDir = path.dirname(require.resolve('next/package.json', { paths: [path.join(root, 'apps/web')] }));
const sharp = require(require.resolve('sharp', { paths: [nextDir] }));
async function save(file, buffer) {
  const output = path.join(root, file);
  await fs.mkdir(path.dirname(output), { recursive: true });
  await fs.writeFile(output, buffer);
}
async function main() {
  const source = path.join(root, 'apps/web/public/brand/fire-logo-source.png');
  const logo = await sharp(source).extract({ left: 116, top: 112, width: 1558, height: 704 }).png().toBuffer();
  const mark = await sharp(source).extract({ left: 116, top: 112, width: 584, height: 704 }).png().toBuffer();
  await save('apps/web/public/brand/fire-logo.png', logo);
  await save('apps/web/public/brand/fire-mark.png', mark);
  await save('apps/mobile/assets/images/fire-logo.png', logo);
  async function icon(size, background = '#20242A', monochrome = false) {
    let art = await sharp(mark).resize(Math.round(size * .56), Math.round(size * .68), { fit: 'inside' }).png().toBuffer();
    if (monochrome) art = await sharp(art).linear([0, 0, 0, 1], [255, 255, 255, 0]).png().toBuffer();
    return sharp({ create: { width: size, height: size, channels: 4, background } }).composite([{ input: art, gravity: 'centre' }]).png().toBuffer();
  }
  for (const [file, size] of [
    ['apps/web/src/app/icon.png', 512], ['apps/web/src/app/apple-icon.png', 180],
    ['apps/web/public/icons/icon-192.png', 192], ['apps/web/public/icons/icon-512.png', 512],
    ['apps/web/public/icons/icon-maskable-512.png', 512], ['apps/mobile/assets/images/icon.png', 1024],
    ['apps/mobile/assets/images/favicon.png', 48],
  ]) await save(file, await icon(size));
  await save('apps/mobile/assets/images/android-icon-foreground.png', await icon(1024, '#00000000'));
  await save('apps/mobile/assets/images/android-icon-monochrome.png', await icon(1024, '#00000000', true));
  await save('apps/mobile/assets/images/splash-icon.png', await icon(512, '#00000000'));
  await save('apps/mobile/assets/images/android-icon-background.png', await sharp({ create: { width: 1024, height: 1024, channels: 4, background: '#20242A' } }).png().toBuffer());
  const image = await icon(32);
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2); header.writeUInt16LE(1, 4);
  header[6] = 32; header[7] = 32;
  header.writeUInt16LE(1, 10); header.writeUInt16LE(32, 12);
  header.writeUInt32LE(image.length, 14); header.writeUInt32LE(22, 18);
  await save('apps/web/src/app/favicon.ico', Buffer.concat([header, image]));
  console.log('Approved FIRE logo exported for web, PWA, native and splash.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
