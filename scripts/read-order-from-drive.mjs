#!/usr/bin/env node
/**
 * scripts/read-order-from-drive.mjs
 *
 * Läser beställningar från Google-dokumentet SWISH_JULKORT_ORDER i Drive-mappen
 * Julkort_Swish via befintlig `gdrive`-klient och skriver ut översta aktiva order
 * (Status: NY) direkt i terminalen för låg token-förbrukning.
 *
 * Användning:
 *   node scripts/read-order-from-drive.mjs          # Visar översta order med Status: NY
 *   node scripts/read-order-from-drive.mjs --all    # Visar hela SWISH_JULKORT_ORDER
 *   node scripts/read-order-from-drive.mjs --json   # Strukturerad JSON för aktiva ordrar
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const ORDER_DOC_ID = process.env.SWISH_ORDER_DOC_ID || '1xnP7gkqNTISaIM5s0x-1Qf-QP0A7ER0jcEpgvAc6Wu4';
const TMP_DIR = path.join(REPO_ROOT, '.tmp-drive');
const CACHE_FILE = path.join(TMP_DIR, 'SWISH_JULKORT_ORDER.md');

function parseArgs(argv) {
  return {
    all: argv.includes('--all'),
    json: argv.includes('--json'),
  };
}

function unescapeDocMarkdown(md) {
  return md.replace(/\\([#_*[\]()+-])/g, '$1');
}

function parseOrders(markdown) {
  const clean = unescapeDocMarkdown(markdown);
  const lines = clean.split(/\r?\n/);
  const orders = [];
  let current = null;

  for (const line of lines) {
    const headerMatch = line.match(/^#{1,3}\s*\*?\*?(ORDER\s*#\d+[^*]*)\*?\*?\s*$/i);
    if (headerMatch) {
      if (current) orders.push(current);
      current = {
        id: headerMatch[1].trim(),
        status: 'OKÄND',
        phase: '',
        lines: [line],
      };
      continue;
    }

    if (current) {
      // Stop capturing if another unrelated top-level heading appears
      if (/^#\s+/.test(line) && !/ORDER\s*#/i.test(line)) {
        orders.push(current);
        current = null;
        continue;
      }
      current.lines.push(line);

      const statusMatch = line.match(/\*\*Status:\*\*\s*(.+)/i);
      if (statusMatch) current.status = statusMatch[1].trim();

      const phaseMatch = line.match(/\*\*Fas:\*\*\s*(.+)/i);
      if (phaseMatch) current.phase = phaseMatch[1].trim();
    }
  }
  if (current) orders.push(current);

  return orders.map((o) => ({
    id: o.id,
    status: o.status,
    phase: o.phase,
    body: o.lines.join('\n').trim(),
  }));
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  fs.mkdirSync(TMP_DIR, { recursive: true });

  execFileSync('gdrive', ['readonly', 'export', ORDER_DOC_ID, CACHE_FILE, '--format', 'md'], {
    cwd: REPO_ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const raw = fs.readFileSync(CACHE_FILE, 'utf8');

  if (args.all) {
    console.log(unescapeDocMarkdown(raw).trim());
    return;
  }

  const orders = parseOrders(raw);
  const activeOrders = orders.filter((o) => /^NY\b/i.test(o.status));

  if (args.json) {
    console.log(
      JSON.stringify(
        {
          docId: ORDER_DOC_ID,
          docUrl: `https://docs.google.com/document/d/${ORDER_DOC_ID}/edit`,
          activeOrder: activeOrders[0] || null,
          totalOrdersFound: orders.length,
        },
        null,
        2
      )
    );
    return;
  }

  if (activeOrders.length === 0) {
    console.log('Inga nya ordrar (Status: NY) i SWISH_JULKORT_ORDER just nu.');
    if (orders.length > 0) {
      console.log(`Hittade ${orders.length} orderblock: ${orders.map((o) => `${o.id} [${o.status}]`).join(', ')}`);
    }
    return;
  }

  console.log(`=== Aktiv order från SWISH_JULKORT_ORDER (${activeOrders.length} st med Status: NY) ===\n`);
  console.log(activeOrders[0].body);
}

main();
