#!/usr/bin/env node
/**
 * Copy / bundle the vanilla builds used by the static site (no app bundler).
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendor = path.join(root, 'vendor');
fs.mkdirSync(vendor, { recursive: true });

function copy(from, to) {
  fs.copyFileSync(path.join(root, from), path.join(vendor, to));
  console.log('copied', to);
}

copy('node_modules/bezier-easing/dist/bezier-easing.min.js', 'bezier-easing.js');
copy('node_modules/motion/dist/motion.js', 'motion.js');

function bundle(entry, outfile, globalName) {
  const r = spawnSync(
    'npx',
    [
      '--yes',
      'esbuild',
      entry,
      '--bundle',
      '--format=iife',
      `--global-name=${globalName}`,
      '--minify',
      `--outfile=${path.join(vendor, outfile)}`
    ],
    { cwd: root, encoding: 'utf8' }
  );
  if (r.status !== 0) {
    console.error(r.stderr || r.stdout);
    process.exit(1);
  }
  console.log('bundled', outfile);
}

const nfEntry = path.join(vendor, '.number-flow-entry.js');
fs.writeFileSync(nfEntry, "import 'number-flow';\n");
bundle(nfEntry, 'number-flow.js', 'NumberFlowBundle');
fs.unlinkSync(nfEntry);

const dndEntry = path.join(vendor, '.dnd-kit-entry.js');
fs.writeFileSync(
  dndEntry,
  "export { DragDropManager } from '@dnd-kit/dom';\nexport { Sortable, isSortable } from '@dnd-kit/dom/sortable';\n"
);
bundle(dndEntry, 'dnd-kit.js', 'DndKit');
fs.unlinkSync(dndEntry);
