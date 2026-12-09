import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { WORLD_STAGE_LOAD_MS, computeWorldRound } from '../cloudflare/noteschallenge-auth/worker.js';

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL('../world-3d-logic.js', import.meta.url), 'utf8'), ctx);
const Logic = ctx.MusicPartyWorldLogic;
const html = fs.readFileSync(new URL('../world-3d.html', import.meta.url), 'utf8');

function rngOf(seed) {
  return Logic.createSeededRng(seed);
}

test('Party Shiba rotY stays 0', () => {
  const declared = html.match(/const PARTY_SHIBA_ROTY = ([^;]+);/);
  assert.ok(declared, 'PARTY_SHIBA_ROTY must be declared');
  assert.equal(declared[1].trim(), '0');
  const uses = [...html.matchAll(/\.rotation\.y = ([^;]+);/g)].map((m) => m[1].trim());
  const shibaUses = uses.filter((value) => value === 'PARTY_SHIBA_ROTY');
  assert.ok(shibaUses.length >= 3, 'mesh, rig, and animal root all use PARTY_SHIBA_ROTY');
  assert.equal(html.includes('PARTY_SHIBA_ROTY = 0'), true);
});

test('wait scene is a pure platform and portals live only on the play scene', () => {
  const portalBlock = html.slice(html.indexOf('const PORTALS = ['), html.indexOf('const modeArenaGroup'));
  assert.match(portalBlock, /playRoot\.add\(g\)/);
  assert.match(portalBlock, /g\.visible = false/);
  assert.equal(portalBlock.includes('waitRoot'), false);
  assert.match(html, /if \(playRoot\.parent\) scene\.remove\(playRoot\)/);
  assert.match(html, /if \(!waitRoot\.parent\) scene\.add\(waitRoot\)/);
  const show = html.slice(html.indexOf('function syncPortalVisibility'), html.indexOf('function syncPortalVisibility') + 420);
  assert.match(show, /visualScene === 'play'/);
  assert.match(show, /effectiveMode === 'free'/);
  assert.match(html, /setWorldScene\('wait'\)/);
  assert.match(html, /id="btnLobbyStartShow"/);
  assert.match(html, /function showStageLoadCard/);
});

test('loading card holds the first-question clock until questionEpochMs', () => {
  assert.equal(Logic.STAGE_LOAD_MS, WORLD_STAGE_LOAD_MS);
  assert.match(html, /function isStageLoadHold/);
  const stages = Logic.resolveStagesForModeState({ mode: 'tiles' });
  const rng = rngOf(74);
  for (let i = 0; i < 48; i++) {
    const roundSec = 8 + Math.floor(rng() * 13);
    const start = 1_700_000_000_000 + Math.floor(rng() * 5_000_000);
    const ms = {
      phase: 'playing',
      mode: 'tiles',
      topic: 'notes',
      level: 'basic',
      stages,
      stageIndex: 0,
      questionIndex: 0,
      seed: 20 + i,
      seq: 3,
      epochMs: start,
      questionEpochMs: start + Logic.STAGE_LOAD_MS,
      settings: { autoAdvance: false, roundSec, revealSec: 3, escalate: false, shuffleOptions: false }
    };
    const early = start + Math.floor(rng() * Logic.STAGE_LOAD_MS);
    const client = Logic.computeSyncedRound(ms, early);
    const server = computeWorldRound(ms, early);
    assert.equal(client.timeLeft, roundSec);
    assert.equal(server.timeLeft, roundSec);
    assert.equal(client.questionIndex, 0);
    const opened = start + Logic.STAGE_LOAD_MS + 400;
    const after = Logic.computeSyncedRound(ms, opened);
    assert.ok(after.timeLeft < roundSec && after.timeLeft > roundSec - 1);
  }
});

test('humans-only crowd adds no bots, and a positive crowd never exceeds 49', () => {
  const rng = rngOf(50);
  for (let i = 0; i < 80; i++) {
    const target = Math.floor(rng() * 90) - 10;
    const remote = Math.floor(rng() * 70) - 5;
    const n = Logic.desiredBotCount(target, remote);
    assert.ok(n >= 0 && n <= 49);
    if (target <= 0) assert.equal(n, 0);
    else {
      const rem = Math.max(0, Math.floor(remote) || 0);
      assert.equal(n, Math.max(0, Math.min(49, Math.floor(target) - 1 - rem)));
    }
  }
  assert.equal(Logic.desiredBotCount(0, 12), 0);
  assert.equal(Logic.desiredBotCount(-3, 0), 0);
  assert.equal(Logic.generateBotRoster(Logic.desiredBotCount(0, 40)).length, 0);
  assert.match(html, /Logic\.desiredBotCount\(state\.targetCrowd, remotePlayers\.size\)/);
  assert.match(html, /data-crowd="0"/);
});

test('mini leaderboard pins self at rank 7 or worse, and results pin self past the top 50', () => {
  const rng = rngOf(920);
  for (let n = 0; n < 30; n++) {
    const count = 1 + Math.floor(rng() * 70);
    const entries = [];
    for (let i = 0; i < count; i++) {
      entries.push({ name: 'P' + i, score: Math.floor(rng() * 500), isMe: false, isBot: false });
    }
    const meAt = Math.floor(rng() * count);
    entries[meAt].isMe = true;
    entries[meAt].name = 'me';
    entries.push({ name: 'bot', score: 9999, isBot: true, isMe: false });
    const mini = Logic.buildPartyStandings(entries, { limit: 6 });
    const show = Logic.buildPartyStandings(entries, { limit: 50 });
    assert.equal(mini.entries.some((row) => row.isBot), false);
    assert.equal(show.entries.some((row) => row.isBot), false);
    assert.equal(mini.total, count);
    assert.ok(show.entries.some((row) => row.isMe));
    assert.equal(show.myRank, show.entries.find((row) => row.isMe).rank);
    if (show.myRank > 6) {
      assert.equal(mini.pinnedSelf, true);
      assert.equal(mini.entries[mini.entries.length - 1].isMe, true);
    } else {
      assert.equal(mini.pinnedSelf, false);
    }
    if (show.myRank > 50) assert.equal(show.pinnedSelf, true);
    else assert.equal(show.pinnedSelf, false);
    assert.ok(show.entries.length <= 51);
  }
  const tie = Logic.buildPartyStandings([
    { name: 'b', score: 10, isMe: false },
    { name: 'a', score: 10, isMe: true }
  ], { limit: 50 });
  assert.equal(tie.entries[0].name, 'a');
  assert.equal(tie.entries[1].name, 'b');
  assert.match(html, /Logic\.buildPartyStandings\(/);
  assert.match(html, /board-row pinned-me/);
  assert.match(html, /podium-item\.me \{ position: sticky/);
  assert.match(html, /scrollIntoView\(\{ block: 'nearest' \}\)/);
});

test('viewports at or under 920px keep a rank button outside the hidden mini board', () => {
  assert.match(html, /@media \(max-width: 920px\)/);
  assert.match(html, /\.board-mini \{ display: none; \}/);
  assert.match(html, /\.mobile-rank-btn \{ display: inline-flex; \}/);
  assert.match(html, /id="btnMobileRank"/);
  const miniStart = html.indexOf('id="boardMini"');
  const miniEnd = html.indexOf('</aside>', miniStart);
  assert.equal(html.slice(miniStart, miniEnd).includes('btnMobileRank'), false);
  assert.match(html, /getElementById\('btnMobileRank'\)/);
});

test('pending claims keep the local score, and an empty queue or a reconnect takes the server score', () => {
  const rng = rngOf(11);
  for (let i = 0; i < 40; i++) {
    const local = Math.floor(rng() * 800);
    const server = Math.floor(rng() * 800);
    const pending = Math.floor(rng() * 6);
    if (pending > 0) {
      assert.equal(Logic.applySyncedSelfScore(local, server, pending, false), local);
    } else {
      assert.equal(Logic.applySyncedSelfScore(local, server, 0, false), server);
    }
    assert.equal(Logic.applySyncedSelfScore(local, server, pending, true), server);
  }
  assert.equal(Logic.applySyncedSelfScore(40, 0, 0, false), 0);
  assert.equal(Logic.applySyncedSelfScore(40, undefined, 2, false), 40);
  assert.match(html, /Logic\.applySyncedSelfScore\(/);
});

test('party coat drops Kenney metalness maps and animal bodies are not posterized black', () => {
  assert.match(html, /mat\.metalnessMap = null/);
  assert.match(html, /mat\.metalness = 0/);
  assert.match(html, /mat\.emissive\.setHex\(0x2a211c\)/);
  assert.match(html, /const scale = Math\.sqrt\(span\)/);
  assert.doesNotMatch(html, /posteriz/i);
  assert.doesNotMatch(html, /diffuseColor\.rgb = vec3\(0/);
  // Node reads the loader source. It does not sample GLB texels in a browser.
  assert.match(html, /PARTY_FUR_TINT/);
});
