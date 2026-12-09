#!/usr/bin/env node
/**
 * Capacitor webDir. Root is the source of truth; www/ is regenerated here.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const www = path.join(root, 'www');

const SKIP = new Set([
  'www',
  'node_modules',
  'ios',
  'android',
  'cloudflare',
  'scripts',
  'docs',
  'godot-music-party',
  '教具',
  'package.json',
  'package-lock.json',
  'capacitor.config.ts',
  'PRIVACY.md',
  'Code.gs'
]);

export function syncWww() {
  fs.mkdirSync(www, { recursive: true });
  const names = fs.readdirSync(root).filter((name) => !name.startsWith('.') && !SKIP.has(name));
  const keep = new Set(names);
  for (const existing of fs.readdirSync(www)) {
    if (!keep.has(existing)) fs.rmSync(path.join(www, existing), { recursive: true, force: true });
  }
  for (const name of names) {
    fs.cpSync(path.join(root, name), path.join(www, name), { recursive: true, force: true });
  }
  return names;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const names = syncWww();
  console.log('sync-www:', names.length, 'entries');
}
