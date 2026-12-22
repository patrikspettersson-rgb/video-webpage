#!/usr/bin/env node
/**
 * scripts/prepare-jul-media.mjs  (ORDER #005, Del A)
 *
 * 1. Hämtar råfiler från Drive (Simon & Mathilda) till gitignorerade .tmp-drive/
 * 2. Extraherar ljud 0:04–0:45 ur videon -> jul/assets/memories-audio.mp3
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

async function main() {
  fs.mkdirSync(path.join(JUL, 'assets'), { recursive: true });
  const dirs = {};
  for (const [slug, r] of Object.entries(RECIPIENTS)) {
    console.log(`Hämtar ${slug}…`);
    dirs[slug] = fetchFolder(slug, r);
  }

  // Ljud 0:04–0:45 (41 s)
  const video = path.join(dirs.simon, '20241129_222120.mp4');
  const audioOut = path.join(JUL, 'assets', 'memories-audio.mp3');
  execFileSync(ffmpeg, [
    '-y', '-v', 'error', '-ss', '4', '-t', '41', '-i', video, '-vn', '-ac', '2',
    '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.8,afade=t=out:st=40.2:d=0.8,atrim=0:41',
    '-b:a', '128k', audioOut,
  ]);
  console.log('✔ memories-audio.mp3');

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
