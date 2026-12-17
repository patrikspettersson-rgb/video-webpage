#!/usr/bin/env node
/**
 * scripts/sync-status-to-drive.mjs
 *
 * Genererar/uppdaterar PROJECT_STATUS.md från live git-status, SPEC.md och
 * DEFAULT_CONFIG i ar-test/game.js, och speglar innehållet in-place till
 * Google-dokumentet SWISH_JULKORT_STATUS i Drive-mappen Julkort_Swish.
 *
 * Användning:
 *   node scripts/sync-status-to-drive.mjs
 *   node scripts/sync-status-to-drive.mjs --order "ORDER #001 (Fas 1: Trimma spelkänsla)"
 *   node scripts/sync-status-to-drive.mjs --dry-run
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONFIG } from '../ar-test/game.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const DRIVE_FOLDER_ID = process.env.SWISH_DRIVE_FOLDER_ID || '1dnbwuOzJyEDHtR3YtzFdVi4sYbtWxSCF';
const STATUS_DOC_ID = process.env.SWISH_STATUS_DOC_ID || '19SHD1NUb-d7pjPRGr54IHmIEgYraTYHnyqwMd9xuxzU';
const ORDER_DOC_ID = process.env.SWISH_ORDER_DOC_ID || '1xnP7gkqNTISaIM5s0x-1Qf-QP0A7ER0jcEpgvAc6Wu4';

const LIVE_TEST_URL = 'https://patrikspettersson-rgb.github.io/video-webpage/ar-test/';
const REPO_NAME = 'patrikspettersson-rgb/video-webpage';
const STATUS_FILE = path.join(REPO_ROOT, 'PROJECT_STATUS.md');
const SPEC_FILE = path.join(REPO_ROOT, 'SPEC.md');

function parseArgs(argv) {
  const args = { dryRun: false, noGenerate: false, order: null, note: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') args.dryRun = true;
    else if (a === '--no-generate') args.noGenerate = true;
    else if (a === '--order' && argv[i + 1]) args.order = argv[++i];
    else if (a === '--note' && argv[i + 1]) args.note = argv[++i];
  }
  return args;
}

function runCmd(cmd, args, opts = {}) {
  return execFileSync(cmd, args, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...opts,
  }).trim();
}

function getStockholmTimestamp() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Stockholm',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZoneName: 'short',
  });
  // e.g. "2026-12-17 18:45 CET"
  return fmt.format(now).replace(',', '');
}

function getGitInfo() {
  let hash = 'okänd';
  let subject = '';
  let branch = 'main';
  let dirtyCount = 0;
  try {
    hash = runCmd('git', ['rev-parse', '--short', 'HEAD']);
    subject = runCmd('git', ['log', '-1', '--pretty=%s']);
    branch = runCmd('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
    const porcelain = runCmd('git', ['status', '--porcelain']);
    dirtyCount = porcelain ? porcelain.split('\n').filter(Boolean).length : 0;
  } catch {
    // Fallback if git is unavailable
  }
  return { hash, subject, branch, dirtyCount };
}

function readExistingStatusField(regex, fallback) {
  if (!fs.existsSync(STATUS_FILE)) return fallback;
  const content = fs.readFileSync(STATUS_FILE, 'utf8');
  const match = content.match(regex);
  return match ? match[1].trim() : fallback;
}

function readExistingOpenQuestions() {
  if (!fs.existsSync(STATUS_FILE)) {
    return '- Inga rapporterade ännu — inväntar resultat från första mobiltestet i Safari/Chrome.';
  }
  const content = fs.readFileSync(STATUS_FILE, 'utf8');
  const idx = content.indexOf('## Kända problem / Öppna frågor');
  if (idx === -1) {
    return '- Inga rapporterade ännu — inväntar resultat från första mobiltestet i Safari/Chrome.';
  }
  const after = content.slice(idx + '## Kända problem / Öppna frågor'.length).trim();
  const nextSection = after.indexOf('\n## ');
  const sectionBody = (nextSection === -1 ? after : after.slice(0, nextSection)).trim();
  return sectionBody || '- Inga rapporterade ännu — inväntar resultat från första mobiltestet i Safari/Chrome.';
}

function readSpecCurrentPhase() {
  if (!fs.existsSync(SPEC_FILE)) {
    return 'Fas 0 (Greybox-prototyp i `ar-test/`) pushad — väntar på mobiltest.';
  }
  const spec = fs.readFileSync(SPEC_FILE, 'utf8');
  const m = spec.match(/### Aktuell fas\s*\n\*\s*(.+)/);
  return m ? m[1].trim() : 'Fas 0 (Greybox-prototyp i `ar-test/`) pushad — väntar på mobiltest.';
}

function buildStatusMarkdown({ order, note }) {
  const timestamp = getStockholmTimestamp();
  const git = getGitInfo();
  const currentPhase = readSpecCurrentPhase();
  const lastOrder =
    order ||
    readExistingStatusField(/\*\*Senaste hanterade order:\*\*\s*(.+)/, 'ORDER #000 (Infrastruktur: Drive-brygga)');
  const openQuestions = note ? `- ${note}` : readExistingOpenQuestions();

  const dirtyNote = git.dirtyCount > 0 ? ` *(+${git.dirtyCount} lokala ändringar ej committade)*` : '';
  const commitLine = git.subject
    ? `\`${git.hash}\` — ${git.subject}${dirtyNote}`
    : `\`${git.hash}\`${dirtyNote}`;

  const configJson = JSON.stringify(DEFAULT_CONFIG, null, 2);

  return `# SWISH_JULKORT_STATUS

*Ägare: Antigravity (skriver vid varje synk). Gemini & Patrik läser enbart.*

## Nuläge

- **Senast uppdaterad:** ${timestamp}
- **Repo & branch:** \`${REPO_NAME}\` (\`${git.branch}\`)
- **Senaste commit:** ${commitLine}
- **Fas 0-release (AR/2D-prototyp):** \`fee2ec4\`
- **Aktuell fas (SPEC.md):** ${currentPhase}
- **Live mobiltest-URL:** ${LIVE_TEST_URL}
- **Drive-mapp (\`Julkort_Swish\`):** \`${DRIVE_FOLDER_ID}\`
- **Senaste hanterade order:** ${lastOrder}

## Fas-checklista (enligt SPEC.md)

- [x] **Fas 0:** Greybox-prototyp (\`SPEC.md\` + \`ar-test/\`) lokalt verifierad (0 konsolfel/404:or) och pushad till \`main\` (\`fee2ec4\`) — redo för vardagsrumstest på mobil
- [x] **Infrastruktur (ORDER #000):** Google Drive-statusbrygga (\`.gitignore\`, \`PROJECT_STATUS.md\`, \`scripts/sync-status-to-drive.mjs\`, \`scripts/read-order-from-drive.mjs\`) kopplad mot \`Julkort_Swish\`
- [ ] **Fas 1:** Trimma spelkänsla efter mobiltest och låsa nya defaultvärden i \`ar-test/game.js\` + \`SPEC.md\`
- [ ] **Fas 2:** Narnia-portal, bildgalleri, julmusik, \`recipients/<slug>/config.json\` och illustrerade WebP-bilder (media hämtas från Drive \`Assets/\` & \`Mottagare/\` via \`.tmp-drive/\`)
- [ ] **Fas 3:** Minimal FastAPI-backend mot Neon DB + \`ntfy\`-notis + spärr mot dubbelpling
- [ ] **Fas 4 (Bonus):** Modulära ande-förmågor + WebSocket-multiplayer

## Aktuell default-config (\`ar-test/game.js\`)

\`\`\`json
${configJson}
\`\`\`

## Drive-brygga & kommandon

- **Statusdokument (\`SWISH_JULKORT_STATUS\`):** https://docs.google.com/document/d/${STATUS_DOC_ID}/edit
- **Orderdokument (\`SWISH_JULKORT_ORDER\`):** https://docs.google.com/document/d/${ORDER_DOC_ID}/edit
- **Synka status till Drive:** \`node scripts/sync-status-to-drive.mjs [--order "ORDER #XXX (...)"]\`
- **Läs aktiv order från Drive:** \`node scripts/read-order-from-drive.mjs [--all | --json]\`

## Kända problem / Öppna frågor

${openQuestions}
`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args.noGenerate) {
    const md = buildStatusMarkdown({ order: args.order, note: args.note });
    fs.writeFileSync(STATUS_FILE, md, 'utf8');
    console.log(`Uppdaterade ${path.relative(REPO_ROOT, STATUS_FILE)}`);
  }

  if (args.dryRun) {
    console.log('[dry-run] Hoppar över uppladdning till Google Drive.');
    return;
  }

  // Push Markdown in-place to the existing Google Doc (preserves ID, link & permissions)
  const out = runCmd('gdrive', [
    'mutate',
    'update',
    STATUS_DOC_ID,
    STATUS_FILE,
    '--mime-type',
    'text/markdown',
  ]);
  if (out) console.log(out);
  console.log(`Synkad till SWISH_JULKORT_STATUS: https://docs.google.com/document/d/${STATUS_DOC_ID}/edit`);
}

main();
