#!/usr/bin/env node
/**
 * scripts/prepare-jul-media.mjs  (ORDER #005, Del A)
 *
 * 1. Hämtar råfiler från Drive (Simon & Mathilda) till gitignorerade .tmp-drive/
 * 2. (ORDER #007: memories-audio.mp3 används inte längre — endast xmas-calm/xmas-chase.)
 * 3. Konverterar foton -> WebP (max 1200px, q82, EXIF-orientering)
 * 4. Genererar jul/recipients/<slug>/config.json (3 lyktor) — skriver INTE över befintlig config
 *    (använd --force-config för att skriva om).
 *
 * Verktyg: ffmpeg (PATH eller npm-paketet ffmpeg-static) och sharp.
 * Sätt SWISH_TOOLS_DIR till en katalog med node_modules om de inte finns i repot.
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '.tmp-drive');
const JUL = path.join(ROOT, 'jul');
const FORCE_CONFIG = process.argv.includes('--force-config');

const req = createRequire(path.join(process.env.SWISH_TOOLS_DIR || ROOT, 'noop.js'));
const sharp = req('sharp');
let ffmpeg = 'ffmpeg';
try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { ffmpeg = req('ffmpeg-static'); }

const RECIPIENTS = {
  simon: {
    folder: '1UnUDsX_ZHXsQgU8jYURUyCLO1vIrGuj_',
    name: 'Simon',
    doorGreeting: 'God Jul Simon',
  },
  mathilda: {
    folder: '1RV-orzvfp3y5HcKXD-adlkGZ1fVTdydR',
    name: 'Mathilda',
    doorGreeting: 'God Jul Mathilda',
  },
};

const gdrive = (...a) => execFileSync('gdrive', a, { encoding: 'utf8', maxBuffer: 1 << 26 });

function listFolder(id) {
  return JSON.parse(gdrive('readonly', 'ls', id, '--json'));
}

function fetchFolder(slug, { folder }) {
  const dir = path.join(TMP, slug);
  fs.mkdirSync(dir, { recursive: true });
  const files = listFolder(folder);
  for (const f of files) {
    const out = path.join(dir, f.name || f.Name);
    if (fs.existsSync(out)) continue;
    console.log(`  ↓ ${slug}/${f.name || f.Name}`);
    gdrive('readonly', 'download', f.id || f.ID, '--out', out);
  }
  return dir;
}

// ORDER #006: målade assets + 2 MP3 från Drive Julkort_Swish/Assets
const ASSETS_FOLDER = '1PZYceodPmW3dbzL-wv4QPMPw7Rxq87PQ';
const IMG = (src, dest, max, quality, extra = {}) => ({ src, dest, max, quality, extra });
const IMAGES = [
  IMG('narnia-gate.jpg', 'narnia-gate.webp', 1440, 84), IMG('narnia-forest.jpg', 'narnia-forest.webp', 1440, 84),
  IMG('narnia-forest-lamp-left.jpg', 'narnia-forest-lamp-left.webp', 1440, 84),
  IMG('narnia-forest-lamp-right.jpg', 'narnia-forest-lamp-right.webp', 1440, 84),
  IMG('narnia-glade-lamp.jpg', 'narnia-glade-lamp.webp', 1440, 84), IMG('greeting-card.jpg', 'greeting-card.webp', 1440, 84),
  IMG('julos-wallpaper.jpg', 'julos-wallpaper.webp', 1440, 84), IMG('spotify-bg.jpg', 'spotify-bg.webp', 1440, 84),
  IMG('instagram-bg.jpg', 'instagram-bg.webp', 1440, 84), IMG('candy-bg.jpg', 'candy-bg.webp', 1440, 84),
  IMG('settings-bg.jpg', 'settings-bg.webp', 1440, 84),
  IMG('swish-spirit-v2-idle.png', 'swish-spirit.webp', 768, 88, { alphaQuality: 100, refresh: true }),
  IMG('swish-spirit-v2-idle.png', 'swish-spirit-idle.webp', 768, 88, { alphaQuality: 100, refresh: true }),
  IMG('swish-spirit-v2-laugh.png', 'swish-spirit-laugh.webp', 768, 88, { alphaQuality: 100, refresh: true }),
  IMG('swish-spirit-v2-shock.png', 'swish-spirit-shock.webp', 768, 88, { alphaQuality: 100, refresh: true }),
  IMG('swish-spirit-v2-dizzy.png', 'swish-spirit-dizzy.webp', 768, 88, { alphaQuality: 100, refresh: true }),
  IMG('instagram-decoy.png', 'instagram-decoy.webp', 900, 85),
  IMG('settings-hand.png', 'settings-hand.webp', 900, 85), IMG('spotify-vinyl.png', 'spotify-vinyl.webp', 900, 85),
  IMG('swish-vault.png', 'swish-vault.webp', 900, 85),
  ...['spotify', 'instagram', 'candy', 'settings', 'swish'].map((n) =>
    IMG(`icon-${n}.png`, `icon-${n}.webp`, 384, 88, { lossless: false, alphaQuality: 100 })),
  ...Array.from({ length: 12 }, (_, idx) => {
    const n = String(idx + 1).padStart(2, '0');
    return IMG(`hp-quiz-${n}.jpg`, `hp-quiz-${n}.webp`, 900, 84);
  }),
];
const AUDIO = ['xmas-calm.mp3', 'xmas-chase.mp3'];

async function prepareAssets() {
  const raw = path.join(TMP, 'assets-raw');
  fs.mkdirSync(raw, { recursive: true });
  const out = path.join(JUL, 'assets');
  const byName = new Map(listFolder(ASSETS_FOLDER).map((f) => [f.name || f.Name, f.id || f.ID]));
  const FORCE = process.argv.includes('--force-assets');
  const todo = IMAGES.filter((i) => FORCE || !fs.existsSync(path.join(out, i.dest)));
  const audioTodo = AUDIO.filter((n) => FORCE || !fs.existsSync(path.join(out, n)));
  const needed = new Map();
  for (const i of todo) needed.set(i.src, FORCE);
  for (const n of audioTodo) needed.set(n, true);
  for (const [n, overwrite] of needed.entries()) {
    const dest = path.join(raw, n);
    if (!overwrite && fs.existsSync(dest)) continue;
    if (!byName.has(n)) throw new Error(`Saknas i Drive: ${n}`);
    console.log(`  ↓ assets/${n}`);
    if (fs.existsSync(dest)) fs.unlinkSync(dest);
    gdrive('readonly', 'download', byName.get(n), '--out', dest);
  }
  for (const i of todo) {
    const { refresh, ...webpOpts } = i.extra || {};
    await sharp(path.join(raw, i.src))
      .resize({ width: i.max, height: i.max, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: i.quality, ...webpOpts })
      .toFile(path.join(out, i.dest));
  }
  console.log(`✔ ${todo.length} WebP (befintliga hoppas över; --force-assets skriver om alla)`);
  for (const n of audioTodo) {
    // 104 kbps, loudnorm, försiktig ~0,8 s in-/uttoning, behåll full 3-minuterslängd
    execFileSync(ffmpeg, ['-y', '-v', 'error', '-i', path.join(raw, n), '-vn', '-ac', '2',
      '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.8,areverse,afade=t=in:st=0:d=0.8,areverse',
      '-b:a', '104k', path.join(out, n)]);
  }
  console.log(`✔ ${audioTodo.length} mp3`);
}

async function main() {
  fs.mkdirSync(path.join(JUL, 'assets'), { recursive: true });
  if (process.argv.includes('--assets-only')) return prepareAssets();
  const dirs = {};
  for (const [slug, r] of Object.entries(RECIPIENTS)) {
    console.log(`Hämtar ${slug}…`);
    dirs[slug] = fetchFolder(slug, r);
  }

  await prepareAssets();

  for (const [slug, r] of Object.entries(RECIPIENTS)) {
    const outDir = path.join(JUL, 'recipients', slug, 'photos');
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    const imgs = fs.readdirSync(dirs[slug]).filter((n) => /\.(jpe?g|png|webp|heic)$/i.test(n)).sort();
    const photos = [];
    let i = 1;
    for (const n of imgs) {
      const dest = `photo-${String(i++).padStart(2, '0')}.webp`;
      await sharp(path.join(dirs[slug], n))
        .rotate()
        .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toFile(path.join(outDir, dest));
      photos.push(`photos/${dest}`);
    }
    console.log(`✔ ${slug}: ${photos.length} foton`);

    const cfgPath = path.join(JUL, 'recipients', slug, 'config.json');
    if (fs.existsSync(cfgPath) && !FORCE_CONFIG) { console.log('  (config.json finns — rör ej)'); continue; }
    const lamps = [0, 1, 2].map(() => []);
    photos.forEach((p, idx) => lamps[idx % 3].push(p));
    const titles = ['Lykta 1 — Minnen', 'Lykta 2 — Äventyr', 'Lykta 3 — Tillsammans'];
    const texts = [
      'Här börjar vandringen — redigera gärna den här texten.',
      'Mitt i skogen finns de bästa stunderna — redigera gärna.',
      'Och tillsammans är det bäst — redigera gärna.',
    ];
    const cfg = {
      name: r.name,
      doorGreeting: r.doorGreeting,
      forestIntro: 'Gå längs stigen och tänd minnena, en lykta i taget.',
      giftHeadline: `En julklapp till ${r.name}`,
      giftSubtext: 'Något glittrar i snön… Ta emot din jul-Swish!',
      winHeadline: `Fångad! God Jul ${r.name}!`,
      winMessage: 'Din jul-Swish är på väg — kolla din riktiga Swish-app. God Jul!',
      webhookUrl: '',
      lamps: lamps.map((ph, k) => ({
        title: titles[k],
        text: texts[k],
        photos: ph.map((src) => ({ src, caption: '' })),
      })),
    };
    fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n');
    console.log(`✔ ${slug}/config.json`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
