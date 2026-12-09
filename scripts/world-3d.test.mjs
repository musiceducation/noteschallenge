import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import worker, {
  WORLD_ACTIVE_TTL_MS,
  WORLD_BONK_IMMUNITY_MS,
  WORLD_STAGE_LOAD_MS,
  WORLD_HIT_COOLDOWN_MS,
  WORLD_PUBLIC_IDLE_TTL_MS,
  WORLD_RECONNECT_GRACE_MS,
  WORLD_ROOM_IDLE_TTL_MS,
  computeWorldRound,
  normalizeWorldQuiz,
  normalizeWorldSettings,
  resolveWorldChallenge,
  resolveWorldChallengeForRoom,
  signSessionToken
} from '../cloudflare/noteschallenge-auth/worker.js';

const SECRET = 'world-test-secret-world-test-secret';

function createBarrier(count) {
  let arrived = 0;
  let release;
  const done = new Promise((resolve) => { release = resolve; });
  return async function wait() {
    arrived += 1;
    if (arrived >= count) release();
    await done;
  };
}

function createSharedWorldD1(opts = {}) {
  const users = new Map();
  const roster = new Map();
  const worldRooms = new Map();
  const worldPlayers = new Map(); // key: `${room_code}::${player_id}`
  const worldQuizzes = new Map();
  const worldQuizTokens = new Map();
  const schoolDomains = [];
  const stats = {
    roomCasConflicts: 0,
    roomInsertConflicts: 0,
    playerCasConflicts: 0,
    playerInsertConflicts: 0
  };
  const onOp = opts.onOp || null;

  async function hook(op, compact, args) {
    if (onOp) await onOp(op, compact, args);
  }

  return {
    users,
    roster,
    worldRooms,
    worldPlayers,
    worldQuizzes,
    worldQuizTokens,
    schoolDomains,
    stats,
    prepare(sql) {
      const compact = sql.replace(/\s+/g, ' ').trim();
      if (compact.includes('FROM users')) {
        return { bind(sub) { return { async first() { return users.get(sub) || null; } }; } };
      }
      if (compact.includes('FROM roster')) {
        return { bind(email) { return { async first() { return roster.get(String(email || '').toLowerCase()) || null; } }; } };
      }
      if (compact.includes('school_domains')) {
        return {
          async all() { return { results: schoolDomains.slice() }; },
          bind() { return { async all() { return { results: schoolDomains.slice() }; } }; }
        };
      }
      if (compact.includes('world_rooms')) {
        if (compact.startsWith('SELECT')) {
          return {
            bind(code) {
              return {
                async first() {
                  const row = worldRooms.get(code);
                  const snap = row ? Object.assign({}, row) : null;
                  await hook('select_room', compact, [code]);
                  return snap;
                }
              };
            }
          };
        }
        if (compact.startsWith('INSERT')) {
          return {
            bind(code, school_id, host_id, version, state, updated_at) {
              return {
                async run() {
                  await hook('insert_room', compact, [code]);
                  if (worldRooms.has(code)) {
                    stats.roomInsertConflicts += 1;
                    throw new Error('UNIQUE constraint failed: world_rooms.code');
                  }
                  worldRooms.set(code, { code, school_id, host_id, version, state, updated_at });
                  return { success: true, meta: { changes: 1 } };
                }
              };
            }
          };
        }
        if (compact.startsWith('UPDATE')) {
          return {
            bind(school_id, host_id, nextVersion, state, updated_at, code, expectedVersion) {
              return {
                async run() {
                  await hook('update_room', compact, [code, expectedVersion]);
                  const existing = worldRooms.get(code);
                  if (!existing || existing.version !== expectedVersion) {
                    stats.roomCasConflicts += 1;
                    return { success: true, meta: { changes: 0 } };
                  }
                  worldRooms.set(code, { code, school_id, host_id, version: nextVersion, state, updated_at });
                  return { success: true, meta: { changes: 1 } };
                }
              };
            }
          };
        }
      }
      if (compact.includes('world_players')) {
        if (compact.startsWith('SELECT') && compact.includes('AND player_id = ?')) {
          return {
            bind(room_code, player_id) {
              return {
                async first() {
                  const row = worldPlayers.get(`${room_code}::${player_id}`);
                  const snap = row ? Object.assign({}, row) : null;
                  await hook('select_player', compact, [room_code, player_id]);
                  return snap;
                }
              };
            }
          };
        }
        if (compact.startsWith('SELECT')) {
          return {
            bind(room_code) {
              return {
                async all() {
                  await hook('select_players_all', compact, [room_code]);
                  const results = [];
                  for (const row of worldPlayers.values()) {
                    if (row.room_code === room_code) results.push(Object.assign({}, row));
                  }
                  return { results };
                }
              };
            }
          };
        }
        if (compact.startsWith('INSERT')) {
          return {
            bind(room_code, player_id, version, state, updated_at) {
              return {
                async run() {
                  await hook('insert_player', compact, [room_code, player_id]);
                  const k = `${room_code}::${player_id}`;
                  if (worldPlayers.has(k)) {
                    stats.playerInsertConflicts += 1;
                    throw new Error('UNIQUE constraint failed: world_players');
                  }
                  worldPlayers.set(k, { room_code, player_id, version, state, updated_at });
                  return { success: true, meta: { changes: 1 } };
                }
              };
            }
          };
        }
        if (compact.startsWith('UPDATE')) {
          return {
            bind(nextVersion, state, updated_at, room_code, player_id, expectedVersion) {
              return {
                async run() {
                  await hook('update_player', compact, [room_code, player_id, expectedVersion]);
                  const k = `${room_code}::${player_id}`;
                  const existing = worldPlayers.get(k);
                  if (!existing || existing.version !== expectedVersion) {
                    stats.playerCasConflicts += 1;
                    return { success: true, meta: { changes: 0 } };
                  }
                  worldPlayers.set(k, { room_code, player_id, version: nextVersion, state, updated_at });
                  return { success: true, meta: { changes: 1 } };
                }
              };
            }
          };
        }
        if (compact.startsWith('DELETE') && compact.includes('AND player_id = ?')) {
          return {
            bind(room_code, player_id) {
              return {
                async run() {
                  const deleted = worldPlayers.delete(`${room_code}::${player_id}`);
                  return { success: true, meta: { changes: deleted ? 1 : 0 } };
                }
              };
            }
          };
        }
        if (compact.startsWith('DELETE')) {
          return {
            bind(room_code) {
              return {
                async run() {
                  let count = 0;
                  for (const [k, row] of worldPlayers.entries()) {
                    if (row.room_code === room_code) {
                      worldPlayers.delete(k);
                      count += 1;
                    }
                  }
                  return { success: true, meta: { changes: count } };
                }
              };
            }
          };
        }
      }
      if (compact.includes('world_quizzes')) {
        if (compact.startsWith('SELECT') && compact.includes('WHERE school_id = ? AND teacher_sub = ?')) {
          return {
            bind(school_id, teacher_sub) {
              return {
                async all() {
                  const results = [];
                  for (const row of worldQuizzes.values()) {
                    if (row.school_id === school_id && row.teacher_sub === teacher_sub) results.push(Object.assign({}, row));
                  }
                  return { results };
                }
              };
            }
          };
        }
        if (compact.startsWith('SELECT') && compact.includes('WHERE id = ?')) {
          return {
            bind(id) {
              return {
                async first() {
                  const row = worldQuizzes.get(id);
                  return row ? Object.assign({}, row) : null;
                }
              };
            }
          };
        }
        if (compact.startsWith('INSERT')) {
          return {
            bind(id, school_id, teacher_sub, title, brief, status, items, stages, settings, updated_at) {
              return {
                async run() {
                  worldQuizzes.set(id, { id, school_id, teacher_sub, title, brief, status, items, stages, settings, updated_at });
                  return { success: true, meta: { changes: 1 } };
                }
              };
            }
          };
        }
        if (compact.startsWith('UPDATE')) {
          return {
            bind(title, brief, status, items, stages, settings, updated_at, id, school_id, teacher_sub) {
              return {
                async run() {
                  const cur = worldQuizzes.get(id);
                  if (!cur || cur.school_id !== school_id || cur.teacher_sub !== teacher_sub) return { success: true, meta: { changes: 0 } };
                  worldQuizzes.set(id, { id, school_id, teacher_sub, title, brief, status, items, stages, settings, updated_at });
                  return { success: true, meta: { changes: 1 } };
                }
              };
            }
          };
        }
        if (compact.startsWith('DELETE')) {
          return {
            bind(id, school_id, teacher_sub) {
              return {
                async run() {
                  const cur = worldQuizzes.get(id);
                  if (!cur || cur.school_id !== school_id || cur.teacher_sub !== teacher_sub) return { success: true, meta: { changes: 0 } };
                  worldQuizzes.delete(id);
                  return { success: true, meta: { changes: 1 } };
                }
              };
            }
          };
        }
      }
      if (compact.includes('world_quiz_tokens')) {
        if (compact.startsWith('SELECT') && compact.includes('WHERE token_hash = ?')) {
          return {
            bind(token_hash) {
              return {
                async first() {
                  for (const row of worldQuizTokens.values()) {
                    if (row.token_hash === token_hash) return Object.assign({}, row);
                  }
                  return null;
                }
              };
            }
          };
        }
        if (compact.startsWith('SELECT') && compact.includes('WHERE id = ?')) {
          return {
            bind(id) {
              return {
                async first() {
                  const row = worldQuizTokens.get(id);
                  return row ? Object.assign({}, row) : null;
                }
              };
            }
          };
        }
        if (compact.startsWith('SELECT') && compact.includes('WHERE school_id = ? AND teacher_sub = ?')) {
          return {
            bind(school_id, teacher_sub) {
              return {
                async all() {
                  const results = [];
                  for (const row of worldQuizTokens.values()) {
                    if (row.school_id === school_id && row.teacher_sub === teacher_sub) results.push(Object.assign({}, row));
                  }
                  return { results };
                }
              };
            }
          };
        }
        if (compact.startsWith('INSERT')) {
          return {
            bind(id, school_id, teacher_sub, label, token_hash, created_at) {
              return {
                async run() {
                  worldQuizTokens.set(id, { id, school_id, teacher_sub, label, token_hash, created_at, revoked_at: null });
                  return { success: true, meta: { changes: 1 } };
                }
              };
            }
          };
        }
        if (compact.startsWith('UPDATE')) {
          return {
            bind(revoked_at, id, school_id, teacher_sub) {
              return {
                async run() {
                  const cur = worldQuizTokens.get(id);
                  if (!cur || cur.school_id !== school_id || cur.teacher_sub !== teacher_sub) return { success: true, meta: { changes: 0 } };
                  cur.revoked_at = revoked_at;
                  return { success: true, meta: { changes: 1 } };
                }
              };
            }
          };
        }
      }
      throw new Error('unexpected world sql: ' + compact);
    }
  };
}

const ctx = {};
vm.createContext(ctx);
vm.runInContext(
  fs.readFileSync(new URL('../world-3d-logic.js', import.meta.url), 'utf8'),
  ctx
);
const Logic = ctx.MusicPartyWorldLogic;

test('all 6 distinct 3D layouts generate deterministic challenges and match worker resolveWorldChallenge 100%', () => {
  assert.equal(Logic.ARENA_METRICS.maxPlayers, 50);
  assert.equal(Logic.PIANO_STAGE_KEYS.length, 13);
  assert.equal(Logic.ARENA_METRICS.crownTiers.length, 3);

  const modes = ['tiles', 'piano', 'gates', 'turntable', 'freeze', 'crown'];
  const topics = ['mixed', 'notes', 'rhythm', 'ear', 'terms'];
  const levels = [1, 2, 3, 4, 5, 'basic', 'advanced'];

  for (const mode of modes) {
    for (const topic of topics) {
      for (const level of levels) {
        const seed = Logic.hashSeed(`${mode}_${topic}_${level}_round9`);
        const clientA = Logic.generateRoundChallenge(mode, topic, level, seed);
        const clientB = Logic.generateRoundChallenge(mode, topic, level, seed);
        const serverCh = resolveWorldChallenge(mode, topic, level, seed);
        assert.deepEqual(clientA, clientB, `client mismatch for ${mode}/${topic}/${level}`);

        if (mode === 'crown') {
          assert.equal(clientA.orbs.length, 14);
          assert.equal(serverCh.orbs.length, 14);
          assert.deepEqual(
            JSON.parse(JSON.stringify(clientA.orbs.map((o) => ({ label: o.label, good: o.good })))),
            serverCh.orbs,
            `crown orb parity for ${topic}/${level}`
          );
        } else if (mode === 'piano') {
          assert.ok(Logic.PIANO_STAGE_KEYS.some((k) => k.id === clientA.targetKeyId));
          assert.equal(clientA.options.length, 13);
          assert.equal(serverCh.targetKeyId, clientA.targetKeyId, `piano targetKeyId parity for ${topic}/${level}`);
          assert.equal(serverCh.ans, clientA.ans);
        } else {
          const expectedCount = (mode === 'gates' || mode === 'freeze' || mode === 'turntable') ? 4 : 9;
          assert.equal(clientA.options.length, expectedCount);
          assert.ok(clientA.options.includes(clientA.ans), `answer missing in ${mode}/${topic}`);
          assert.equal(new Set(clientA.options).size, expectedCount);
          assert.equal(serverCh.ans, clientA.ans, `ans parity for ${mode}/${topic}/${level}`);
          assert.deepEqual(serverCh.options, JSON.parse(JSON.stringify(clientA.options)), `options parity for ${mode}/${topic}/${level}`);
          assert.equal(serverCh.options[serverCh.correctIndex], clientA.ans);
        }
      }
    }
  }
});

test('Party Mix (mix) mode rotates across 5 layouts with escalating speed & difficulty aligned between client and server', () => {
  const ms = { mode: 'mix', topic: 'mixed', level: 'auto', epochMs: 100000, seed: 888 };
  const expectedLayouts = ['tiles', 'piano', 'gates', 'turntable', 'crown'];
  const cfg = Logic.MODE_CONFIG.mix;
  let offsetMs = 0;
  let prevSpeed = 0;
  let prevBpm = 0;
  let prevTimer = Infinity;

  for (let r = 0; r < 5; r++) {
    const info = Logic.computeSyncedRound(ms, 100000 + offsetMs + 1000);
    const serverInfo = computeWorldRound(ms, 100000 + offsetMs + 1000);
    assert.equal(info.roundNum, r);
    assert.equal(serverInfo.roundNum, r);
    assert.equal(info.showRound, r + 1);
    assert.equal(info.effectiveMode, expectedLayouts[r]);
    assert.equal(serverInfo.effectiveMode, expectedLayouts[r]);
    assert.equal(info.isFinale, r === 4);
    assert.equal(info.escalation.tier, r + 1);
    assert.ok(info.escalation.speedMult > prevSpeed);
    assert.ok(info.escalation.bpm > prevBpm);
    assert.ok(info.escalation.timerFactor < prevTimer);

    prevSpeed = info.escalation.speedMult;
    prevBpm = info.escalation.bpm;
    prevTimer = info.escalation.timerFactor;

    const rDur = Math.max(4.5, Number((cfg.roundSec * info.escalation.timerFactor).toFixed(2)));
    offsetMs += (rDur + cfg.revealSec) * 1000;
  }
});

test('tiles center pit stays closed in lobby and open only while answer tiles exist', () => {
  const pit = Logic.ARENA_METRICS.tilePitHalf;
  const waiting = ['lobby', 'between', 'done', 'free'];
  for (const phase of waiting) {
    assert.equal(Logic.tilesPitIsOpen({
      effectiveMode: 'tiles', mode: 'tiles', roomPhase: phase, tileCount: 0
    }), false, phase);
    assert.equal(Logic.tilesPitIsOpen({
      effectiveMode: 'tiles', mode: 'tiles', roomPhase: phase, tileCount: 9
    }), false, `${phase} stays solid even if tiles were not cleared yet`);
  }

  assert.equal(Logic.tilesPitIsOpen({
    effectiveMode: 'tiles', mode: 'tiles', roomPhase: 'playing', tileCount: 9
  }), true, 'live tiles round keeps the designed center pit');
  assert.equal(Logic.tilesPitIsOpen({
    effectiveMode: 'tiles', mode: 'mix', roomPhase: 'playing', tileCount: 9
  }), true);
  assert.equal(Logic.tilesPitIsOpen({
    effectiveMode: 'tiles', mode: 'tiles', roomPhase: 'playing', tileCount: 0
  }), false, 'cleared arena is a solid deck');
  assert.equal(Logic.tilesPitIsOpen({
    effectiveMode: 'tiles', mode: 'free', roomPhase: 'playing', tileCount: 9
  }), false);
  assert.equal(Logic.tilesPitIsOpen({
    effectiveMode: 'piano', mode: 'piano', roomPhase: 'playing', tileCount: 0
  }), false);

  const lobbyRound = Logic.computeSyncedRound({
    phase: 'lobby',
    mode: 'tiles',
    stages: [{ mode: 'tiles', questionIds: [], questionCount: 5 }],
    stageIndex: 0,
    seed: 12345,
    seq: 1
  }, 1_700_000_000_000);
  assert.equal(lobbyRound.roomPhase, 'lobby');
  assert.equal(lobbyRound.effectiveMode, 'tiles');
  assert.equal(Logic.tilesPitIsOpen({
    effectiveMode: lobbyRound.effectiveMode,
    mode: 'tiles',
    roomPhase: lobbyRound.roomPhase,
    tileCount: 0
  }), false);

  let innerWanderInsideSquare = 0;
  for (let i = 0; i < 50; i++) {
    const sp = Logic.computeSpawnSlot(i, 'tiles');
    const tx = sp.x * 0.6;
    const tz = sp.z * 0.6;
    const spawnInPit = Math.abs(sp.x) <= pit && Math.abs(sp.z) <= pit;
    const wanderInPit = Math.abs(tx) <= pit && Math.abs(tz) <= pit;
    assert.equal(spawnInPit, false, `slot ${i} spawns on the deck`);
    if (i < 25) {
      assert.equal(wanderInPit, true, `inner slot ${i} walks into the tile square`);
      innerWanderInsideSquare += 1;
    }
  }
  assert.equal(innerWanderInsideSquare, 25);

  for (const file of ['world-3d.html', 'www/world-3d.html']) {
    const html = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    assert.match(html, /Logic\.resolveSurfaceHeight\(/, `${file} must use the shared floor query`);
    assert.match(html, /pullCrowdOntoDeck\(/, `${file} must restore the deck when a waiting phase starts`);
    assert.match(html, /Logic\.shouldJumpTilePit\(/, `${file} must jump bots across the live tile pit`);
    assert.doesNotMatch(
      html,
      /if \(Math\.abs\(x\) <= METRICS\.tilePitHalf && Math\.abs\(z\) <= METRICS\.tilePitHalf\) return null;/,
      `${file} must not open the pit unconditionally`
    );
  }
});

function tileGrid(n) {
  const gap = Logic.ARENA_METRICS.tileGap;
  const cols = n <= 4 ? 2 : 3;
  const rows = Math.ceil(n / cols);
  const tiles = [];
  for (let idx = 0; idx < n; idx++) {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const rowCols = (r === rows - 1 && n % cols !== 0) ? (n % cols) : cols;
    tiles.push({
      x: (c - (rowCols - 1) * 0.5) * gap,
      z: (r - (rows - 1) * 0.5) * gap,
      dropped: false
    });
  }
  return tiles;
}

function stepDeckBody(body, dt, ctx, target) {
  const dx = target.x - body.x;
  const dz = target.z - body.z;
  const d = Math.hypot(dx, dz) || 1;
  if (d > 0.75) {
    body.vx += ((dx / d) * 8.5 - body.vx) * Math.min(1, dt * 6);
    body.vz += ((dz / d) * 8.5 - body.vz) * Math.min(1, dt * 6);
  } else {
    body.vx *= 0.84;
    body.vz *= 0.84;
  }
  const here = Logic.resolveSurfaceHeight(body.x, body.z, body.y, ctx);
  const onFloor = here !== null && body.y <= here + 0.08;
  const stepX = body.x + body.vx * dt;
  const stepZ = body.z + body.vz * dt;
  const ahead = Logic.resolveSurfaceHeight(stepX, stepZ, body.y, ctx);
  const pitOpen = Logic.tilesPitIsOpen({
    effectiveMode: ctx.effectiveMode,
    mode: ctx.mode,
    roomPhase: ctx.roomPhase,
    tileCount: (ctx.tiles || []).length
  });
  if (Logic.shouldJumpTilePit(body.x, body.z, stepX, stepZ, here, ahead, pitOpen, onFloor && body.vy <= 0.05)) {
    const imp = Logic.tilePitJumpImpulse(body.x, body.z, target.x, target.z);
    body.vx = imp.vx;
    body.vz = imp.vz;
    body.vy = imp.vy;
  }
  body.x += body.vx * dt;
  body.z += body.vz * dt;
  body.vy -= 28.5 * dt;
  body.y += body.vy * dt;
  const ground = Logic.resolveSurfaceHeight(body.x, body.z, body.y, ctx);
  if (ground !== null && body.y <= ground && body.vy <= 0 && body.y > ground - 2.2) {
    body.y = ground;
    body.vy = 0;
  }
  return ground;
}

test('every role stays on a solid floor in waiting phases and can cross onto live tiles', () => {
  const modes = ['tiles', 'piano', 'gates', 'turntable', 'freeze', 'crown', 'free'];
  const waiting = ['lobby', 'between', 'done'];
  for (const mode of modes) {
    for (const phase of waiting) {
      const ctx = {
        effectiveMode: mode === 'free' ? 'free' : mode,
        mode: mode === 'free' ? 'free' : mode,
        roomPhase: phase,
        tiles: [],
        pianoKeys: [],
        freezeZones: [],
        crownActive: false
      };
      for (let i = 0; i < 50; i++) {
        const sp = Logic.computeSpawnSlot(i, mode === 'gates' || mode === 'piano' ? mode : 'tiles');
        const floor = Logic.resolveSurfaceHeight(sp.x, sp.z, 0.4, ctx);
        assert.equal(floor, 0, `${mode} ${phase} spawn ${i} is deck, got ${floor}`);
        const body = { x: sp.x, y: 7.2, z: sp.z, vx: 0, vy: 0, vz: 0 };
        let minY = body.y;
        for (let f = 0; f < 180; f++) {
          stepDeckBody(body, 1 / 60, ctx, { x: sp.x * 0.6, z: sp.z * 0.6 });
          if (body.y < minY) minY = body.y;
        }
        assert.ok(minY >= -0.05, `${mode} ${phase} slot ${i} fell to ${minY}`);
        assert.ok(
          Math.hypot(body.x, body.z) < Logic.ARENA_METRICS.islandRadius,
          `${mode} ${phase} slot ${i} left the island at ${body.x.toFixed(2)},${body.z.toFixed(2)} y=${body.y.toFixed(2)} from ${sp.x},${sp.z}`
        );
      }
    }
  }

  const center = Logic.resolveSurfaceHeight(0, 0, 0.4, {
    effectiveMode: 'tiles', mode: 'tiles', roomPhase: 'lobby', tiles: []
  });
  assert.equal(center, 0, 'lobby center is solid deck');

  const tiles = tileGrid(9);
  const live = { effectiveMode: 'tiles', mode: 'tiles', roomPhase: 'playing', tiles };
  assert.equal(Logic.resolveSurfaceHeight(0, 0, 0.4, live), 0.62, 'center answer tile is standable');
  assert.equal(Logic.resolveSurfaceHeight(tiles[0].x, tiles[0].z, 1, live), 0.62);
  assert.equal(Logic.resolveSurfaceHeight(3.75, 0, 0.4, live), null, 'gap between tiles is still a pit');
  assert.equal(Logic.resolveSurfaceHeight(20, 0, 0.4, live), 0, 'outer deck stays solid during a tiles round');
  const dropped = tiles.map((t, i) => ({ ...t, dropped: i !== 4 }));
  assert.equal(Logic.resolveSurfaceHeight(tiles[0].x, tiles[0].z, 0.4, { ...live, tiles: dropped }), null, 'wrong tile still drops');
  assert.equal(Logic.resolveSurfaceHeight(tiles[4].x, tiles[4].z, 0.4, { ...live, tiles: dropped }), 0.62, 'correct tile stays');

  const correct = tiles[4];
  for (let i = 0; i < 50; i++) {
    const sp = Logic.computeSpawnSlot(i, 'tiles');
    const body = { x: sp.x, y: 0.4, z: sp.z, vx: 0, vy: 0, vz: 0 };
    let minY = body.y;
    let landed = false;
    for (let f = 0; f < 60 * 8; f++) {
      const g = stepDeckBody(body, 1 / 60, live, correct);
      if (body.y < minY) minY = body.y;
      const half = Logic.ARENA_METRICS.tileSize * 0.52;
      if (g === 0.62 && Math.abs(body.x - correct.x) <= half && Math.abs(body.z - correct.z) <= half) landed = true;
    }
    assert.ok(minY > -2.2, `bot ${i} fell through during a tiles round (${minY})`);
    assert.equal(landed, true, `bot ${i} never reached the correct tile`);
  }

  assert.equal(Logic.pullOntoWaitingDeck(0, 0, 0.4, 3), null);
  const lifted = Logic.pullOntoWaitingDeck(1, 2, -0.5, 4);
  assert.equal(lifted.y, 0.4);
  assert.equal(lifted.x, 1);
  assert.equal(lifted.z, 2);
  const rescued = Logic.pullOntoWaitingDeck(40, 0, -4, 2);
  const slot = Logic.computeSpawnSlot(2, 'tiles');
  assert.equal(rescued.x, slot.x);
  assert.equal(rescued.z, slot.z);

  const white = Logic.PIANO_STAGE_KEYS.find((k) => k.id === 'C4');
  const piano = {
    effectiveMode: 'piano', mode: 'piano', roomPhase: 'playing',
    pianoKeys: [{ ...white, sunk: false }]
  };
  assert.equal(Logic.resolveSurfaceHeight(white.x, white.z, 1, piano), white.topY);
  assert.equal(Logic.resolveSurfaceHeight(0, 20, 0.2, piano), 0, 'piano round deck outside the keys is solid');

  assert.equal(Logic.resolveSurfaceHeight(0, 0, 0.2, {
    effectiveMode: 'crown', mode: 'crown', roomPhase: 'playing', crownActive: true
  }), 0.65, 'standing on the deck inside the pyramid snaps to the first tier');
  assert.equal(Logic.resolveSurfaceHeight(0, 0, 1.5, {
    effectiveMode: 'crown', mode: 'crown', roomPhase: 'playing', crownActive: true
  }), 2.05, 'a jump high enough reaches the crown peak');
  assert.equal(Logic.resolveSurfaceHeight(30, 0, 0.2, {
    effectiveMode: 'crown', mode: 'crown', roomPhase: 'playing', crownActive: true
  }), 0);
  assert.equal(Logic.resolveSurfaceHeight(0, 0, 0.2, {
    effectiveMode: 'crown', mode: 'crown', roomPhase: 'lobby', crownActive: false
  }), 0, 'crown lobby without the pyramid is flat deck');

  const zone = Logic.ARENA_METRICS.freezeCoords[0];
  assert.equal(Logic.resolveSurfaceHeight(zone.x, zone.z, 0.2, {
    effectiveMode: 'freeze', mode: 'freeze', roomPhase: 'playing',
    freezeZones: [{ x: zone.x, z: zone.z, radius: Logic.ARENA_METRICS.freezeZoneRadius, topY: 0.52 }]
  }), 0.52);
  assert.equal(Logic.resolveSurfaceHeight(0, 0, 0.2, {
    effectiveMode: 'freeze', mode: 'freeze', roomPhase: 'playing', freezeZones: []
  }), 0);

  assert.equal(Logic.resolveSurfaceHeight(0, -13.5, 0.2, {
    effectiveMode: 'gates', mode: 'gates', roomPhase: 'lobby', gatesActive: false
  }), 0, 'gates lobby has no finish-strip lip');
  assert.equal(Logic.resolveSurfaceHeight(0, -13.5, 0.2, {
    effectiveMode: 'gates', mode: 'gates', roomPhase: 'playing', gatesActive: true
  }), 0.45);
  assert.equal(Logic.resolveSurfaceHeight(0, 10, 0.2, {
    effectiveMode: 'gates', mode: 'gates', roomPhase: 'playing', gatesActive: true
  }), 0);
  assert.equal(Logic.resolveSurfaceHeight(8, 0, 0.2, {
    effectiveMode: 'turntable', mode: 'turntable', roomPhase: 'lobby', turntableActive: false
  }), 0, 'turntable lobby is flat deck');
  assert.equal(Logic.resolveSurfaceHeight(8, 0, 0.2, {
    effectiveMode: 'turntable', mode: 'turntable', roomPhase: 'playing', turntableActive: true
  }), 0.36);
  assert.equal(Logic.resolveSurfaceHeight(30, 0, 0.2, {
    effectiveMode: 'turntable', mode: 'turntable', roomPhase: 'playing', turntableActive: true
  }), 0);
  assert.equal(Logic.resolveSurfaceHeight(0, 0, 0.2, {
    effectiveMode: 'free', mode: 'free', roomPhase: 'free', tiles: tileGrid(9)
  }), 0, 'free roam ignores a leftover tile pit');
});

test('computeTurntableState and computeSpawnSlot work accurately for 50 players', () => {
  const s0 = Logic.computeTurntableState(8, 8, 0);
  assert.equal(s0.onTurntable, true);
  assert.equal(s0.sector, 0);
  assert.ok(Math.hypot(s0.carryVx, s0.carryVz) > 1.0);

  const outside = Logic.computeTurntableState(25, 0, 0);
  assert.equal(outside.onTurntable, false);
  assert.equal(outside.sector, -1);

  for (const mode of ['piano', 'gates', 'tiles']) {
    const slots = [];
    for (let i = 0; i < 50; i++) slots.push(Logic.computeSpawnSlot(i, mode));
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        const dist = Math.hypot(slots[i].x - slots[j].x, slots[i].z - slots[j].z);
        assert.ok(dist >= 1.5, `spawn overlap in ${mode}`);
      }
    }
  }
});

test('true overlapping concurrency on /world/sync: 8 simultaneous players, same-player CAS retry, and concurrent room creation race never lose positions or scores', async () => {
  let activeBarrier = null;
  let barrierFilter = null;
  const sharedDb = createSharedWorldD1({
    async onOp(op, _sql, args) {
      if (activeBarrier && barrierFilter && barrierFilter(op, args)) {
        await activeBarrier();
      }
    }
  });
  const baseNow = Date.now();
  const isolateA = { DB: sharedDb, JWT_SECRET: SECRET, EXTRA_ALLOWED_EMAILS: 'teacher@school.edu.mo', NOW: baseNow };
  const isolateB = { DB: sharedDb, JWT_SECRET: SECRET, EXTRA_ALLOWED_EMAILS: 'teacher@school.edu.mo', NOW: baseNow };

  async function post(envObj, path, body, token) {
    const headers = { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await worker.fetch(new Request('https://auth.example.com' + path, {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    }), envObj);
    return { status: res.status, data: await res.json() };
  }

  // 1) Concurrent room creation race: 3 peers read world_rooms=null simultaneously and race to INSERT
  activeBarrier = createBarrier(3);
  barrierFilter = (op, args) => op === 'select_room' && args[0] === 'RACE99' && !sharedDb.worldRooms.has('RACE99');
  const raceRes = await Promise.all([
    post(isolateA, '/world/sync', { room: 'RACE99', id: 'p_race_1', clientKey: 'key_race_player_0001', name: '選手1', x: 1, z: 2, modeState: { mode: 'turntable', topic: 'rhythm', seed: 7777 } }),
    post(isolateB, '/world/sync', { room: 'RACE99', id: 'p_race_2', clientKey: 'key_race_player_0002', name: '選手2', x: 3, z: 4, modeState: { mode: 'turntable', topic: 'rhythm', seed: 7777 } }),
    post(isolateA, '/world/sync', { room: 'RACE99', id: 'p_race_3', clientKey: 'key_race_player_0003', name: '選手3', x: 5, z: 6, modeState: { mode: 'turntable', topic: 'rhythm', seed: 7777 } })
  ]);
  activeBarrier = null;
  barrierFilter = null;
  raceRes.forEach((r) => assert.equal(r.status, 200));
  assert.ok(sharedDb.stats.roomInsertConflicts >= 2, 'concurrent room INSERT race should trigger retries');

  // Verify room starts in lobby (does NOT auto-score before host starts!), then host starts turntable show
  assert.equal(raceRes[0].data.modeState.phase, 'lobby', 'fresh room starts in lobby phase');
  assert.equal(raceRes[0].data.roundInfo.roomPhase, 'lobby');
  const hostActor = raceRes.find((r) => r.data.self.isHost);
  const hostId = hostActor.data.self.id;
  const hostNum = hostId.split('_').pop();
  const startedRace = await post(isolateA, '/world/host', {
    room: 'RACE99',
    id: hostId,
    clientKey: `key_race_player_000${hostNum}`,
    action: 'start_show',
    mode: 'turntable',
    topic: 'rhythm',
    seed: 7777,
    settings: { roundSec: 9.0, revealSec: 2.8, escalate: false, autoAdvance: true }
  });
  assert.equal(startedRace.status, 200);
  const seedInfo = startedRace.data.modeState;
  const rInfo = startedRace.data.roundInfo;
  assert.equal(rInfo.roomPhase, 'playing');
  const ch = resolveWorldChallengeForRoom(seedInfo, rInfo);

  // 2) 8 overlapping players syncing concurrently with forced SELECT-before-UPDATE barrier
  isolateA.NOW = baseNow + 600;
  isolateB.NOW = baseNow + 600;
  activeBarrier = createBarrier(8);
  barrierFilter = (op) => op === 'select_player';

  const eightRequests = [];
  for (let i = 1; i <= 8; i++) {
    const isCorrect = i % 2 === 1; // odd players send correct sector, even players try to cheat with wrong sector + forged points
    const envPick = i % 2 === 0 ? isolateB : isolateA;
    eightRequests.push(post(envPick, '/world/sync', {
      room: 'RACE99',
      id: `p_race_${i}`,
      clientKey: `key_race_player_000${i}`,
      name: `選手${i}`,
      x: i * 3,
      y: 0,
      z: -i * 2,
      roundClaim: isCorrect
        ? { roundKey: rInfo.roundKey, sector: ch.correctIndex }
        : { roundKey: rInfo.roundKey, sector: (ch.correctIndex + 1) % 4, points: 999999, won: true }
    }));
  }
  const eightRes = await Promise.all(eightRequests);
  activeBarrier = null;
  barrierFilter = null;

  eightRes.forEach((r) => assert.equal(r.status, 200));

  // Verify final DB state preserved ALL 8 players' positions AND exact server-authoritative scores!
  isolateA.NOW = baseNow + 1200;
  const snap = await post(isolateA, '/world/sync', {
    room: 'RACE99', id: 'p_race_1', clientKey: 'key_race_player_0001', name: '選手1'
  });
  assert.equal(snap.data.players.length, 8, 'all 8 overlapping players preserved');
  for (let i = 1; i <= 8; i++) {
    const p = snap.data.players.find((row) => row.id === `p_race_${i}`);
    assert.ok(p, `player ${i} present`);
    assert.equal(p.x, i * 3, `player ${i} x position preserved`);
    assert.equal(p.z, -i * 2, `player ${i} z position preserved`);
    assert.equal(p.score, i % 2 === 1 ? 165 : 0, `player ${i} server-authoritative score exact`);
  }

  // 3) Same player fires 2 truly overlapping requests that both read the SAME version before either writes
  // Advance to question 1 (past 9.0s + 2.8s = 11.8s) so a new roundKey is active
  isolateA.NOW = baseNow + 13000 + WORLD_STAGE_LOAD_MS;
  isolateB.NOW = baseNow + 13000 + WORLD_STAGE_LOAD_MS;
  const r1Info = computeWorldRound(seedInfo, isolateA.NOW);
  const ch1 = resolveWorldChallengeForRoom(seedInfo, r1Info);

  let hitCount = 0;
  const twoBarrier = createBarrier(2);
  activeBarrier = async () => {
    hitCount += 1;
    if (hitCount <= 2) await twoBarrier();
  };
  barrierFilter = (op, args) => op === 'select_player' && args[1] === 'p_race_2';

  const beforeConflicts = sharedDb.stats.playerCasConflicts;
  const [dupA, dupB] = await Promise.all([
    post(isolateA, '/world/sync', {
      room: 'RACE99', id: 'p_race_2', clientKey: 'key_race_player_0002', name: '選手2',
      x: 19.5, z: -11.5,
      roundClaim: { roundKey: r1Info.roundKey, sector: ch1.correctIndex }
    }),
    post(isolateB, '/world/sync', {
      room: 'RACE99', id: 'p_race_2', clientKey: 'key_race_player_0002', name: '選手2',
      roundClaim: { roundKey: r1Info.roundKey, sector: ch1.correctIndex }
    })
  ]);
  activeBarrier = null;
  barrierFilter = null;

  assert.equal(dupA.status, 200);
  assert.equal(dupB.status, 200);
  assert.ok(sharedDb.stats.playerCasConflicts > beforeConflicts, 'same-player overlapping write MUST trigger CAS conflict and retry');

  const finalP2Row = JSON.parse(sharedDb.worldPlayers.get('RACE99::p_race_2').state);
  assert.equal(finalP2Row.score, 165, 'overlapping duplicate claim must award score EXACTLY ONCE');
  assert.equal(finalP2Row.x, 19.5, 'position update must not be clobbered by claim-only overlapping request');
  assert.equal(finalP2Row.z, -11.5, 'z coordinate preserved across CAS retry');
});

test('/world/sync enforces server-authoritative scoring, teacher classroom auth isolation, school-scoped MUSIC1, idle expiry, latecomer spectating, reconnect grace, and host kick', async () => {
  const sharedDb = createSharedWorldD1();
  const baseNow = Date.now();
  sharedDb.schoolDomains.push(
    { domain: 'schoola.edu.mo', school_id: 'schoolA' },
    { domain: 'schoolb.edu.mo', school_id: 'schoolB' }
  );
  const envA = { DB: sharedDb, JWT_SECRET: SECRET, EXTRA_ALLOWED_EMAILS: 'teacher@schoola.edu.mo', NOW: baseNow };
  const envB = { DB: sharedDb, JWT_SECRET: SECRET, EXTRA_ALLOWED_EMAILS: 'teacher@schoola.edu.mo', NOW: baseNow };

  sharedDb.users.set('t-sub', { sub: 't-sub', email: 'teacher@schoola.edu.mo', name: '林老師', student_name: '林老師', grade: '', class: '' });
  sharedDb.users.set('s1-sub', { sub: 's1-sub', email: 's1@schoola.edu.mo', name: '陳小明', student_name: '陳小明', grade: '1', class: 'A' });
  sharedDb.users.set('s2-sub', { sub: 's2-sub', email: 's2@schoola.edu.mo', name: '李小芳', student_name: '李小芳', grade: '1', class: 'A' });
  sharedDb.users.set('sb-sub', { sub: 'sb-sub', email: 'sb@schoolb.edu.mo', name: '外校生', student_name: '外校生', grade: '2', class: 'B' });
  sharedDb.roster.set('s1@schoola.edu.mo', { email: 's1@schoola.edu.mo', school_id: 'schoolA', grade: '1', class: 'A', student_name: '陳小明', seat: '5' });
  sharedDb.roster.set('s2@schoola.edu.mo', { email: 's2@schoola.edu.mo', school_id: 'schoolA', grade: '1', class: 'A', student_name: '李小芳', seat: '6' });
  sharedDb.roster.set('sb@schoolb.edu.mo', { email: 'sb@schoolb.edu.mo', school_id: 'schoolB', grade: '2', class: 'B', student_name: '外校生', seat: '1' });

  const teacherTok = await signSessionToken({ sub: 't-sub', email: 'teacher@schoola.edu.mo' }, SECRET, baseNow);
  const s1Tok = await signSessionToken({ sub: 's1-sub', email: 's1@schoola.edu.mo' }, SECRET, baseNow);
  const s2Tok = await signSessionToken({ sub: 's2-sub', email: 's2@schoola.edu.mo' }, SECRET, baseNow);
  const sbTok = await signSessionToken({ sub: 'sb-sub', email: 'sb@schoolb.edu.mo' }, SECRET, baseNow);

  async function post(envObj, path, body, token) {
    const headers = { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await worker.fetch(new Request('https://auth.example.com' + path, {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    }), envObj);
    return { status: res.status, data: await res.json() };
  }

  // 1) Teacher opens classroom room CLASS50 -> unauthenticated guest knowing CLASS50 is BLOCKED (401)!
  const rHost = await post(envA, '/world/sync', {
    room: 'CLASS50',
    skin: 0xf59e0b,
    hat: 'conductor',
    x: 0, y: 1.25, z: -2.1,
    modeState: { mode: 'piano', topic: 'notes', level: 'auto', seed: 1234, seq: 1, resetEpoch: true }
  }, teacherTok);
  assert.equal(rHost.status, 200);
  assert.equal(rHost.data.self.isHost, true);
  assert.equal(JSON.stringify(rHost.data).includes('@'), false, 'no email in public payload');

  // Unauthenticated guest with valid clientKey cannot enter teacher-hosted CLASS50!
  const guestBlocked = await post(envB, '/world/sync', {
    room: 'CLASS50', id: 'guest_intruder', clientKey: 'valid_guest_key_123456', name: '未登入訪客'
  });
  assert.equal(guestBlocked.status, 401);
  assert.equal(guestBlocked.data.error, 'classroom_auth_required');

  // Student from School B cannot enter School A's teacher-hosted CLASS50!
  const otherSchoolBlocked = await post(envB, '/world/sync', {
    room: 'CLASS50', x: 1, z: 1
  }, sbTok);
  assert.equal(otherSchoolBlocked.status, 403);
  assert.equal(otherSchoolBlocked.data.error, 'wrong_school');

  // Same-school student joins CLASS50 with custom wardrobe (pattern + face + note hat) -> allowed & synced
  const rS1 = await post(envB, '/world/sync', {
    room: 'CLASS50', skin: 0x38bdf8, hat: 'note', pattern: 'star', face: 'cool', x: 3, y: 0, z: 4
  }, s1Tok);
  assert.equal(rS1.status, 200);
  assert.equal(rS1.data.self.isHost, false);
  assert.equal(rS1.data.self.spectating, false);
  const syncedS1 = rS1.data.players.find((p) => p.id === 'user:s1-sub');
  assert.equal(syncedS1.hat, 'note');
  assert.equal(syncedS1.pattern, 'star');
  assert.equal(syncedS1.face, 'cool');

  // Non-host cannot switch mode (403)
  const badSwitch = await post(envB, '/world/host', {
    room: 'CLASS50', action: 'switch_mode', modeState: { mode: 'turntable', topic: 'rhythm' }
  }, s1Tok);
  assert.equal(badSwitch.status, 403);

  // Teacher configures piano & starts show; test server-authoritative scoring (forged points rejected, real targetKeyId accepted)
  envA.NOW = baseNow + 1000;
  envB.NOW = baseNow + 1000;
  const switched = await post(envA, '/world/host', {
    room: 'CLASS50', action: 'start_show', mode: 'piano', topic: 'notes', seed: 5678
  }, teacherTok);
  assert.equal(switched.status, 200);
  const rKey0 = switched.data.roundInfo.roundKey;
  const pianoCh = resolveWorldChallengeForRoom(switched.data.modeState, switched.data.roundInfo);

  // Forged client points with wrong keyId scores 0 (Wait: wrong claim records awardedRounds[rKey0]=0, so test on s2 first or test wrong on s2 and right on s1)
  envB.NOW = baseNow + 2000;
  const s1Right = await post(envB, '/world/sync', {
    room: 'CLASS50', roundClaim: { roundKey: rKey0, keyId: pianoCh.targetKeyId, points: 999999, won: true }
  }, s1Tok);
  assert.equal(s1Right.data.self.score, 165, 'server ignores forged 999999 and computes exact 165');
  assert.equal(s1Right.data.self.streak, 1);

  // Duplicate claim for same roundKey does NOT double score
  envB.NOW = baseNow + 2500;
  const s1Dup = await post(envB, '/world/sync', {
    room: 'CLASS50', roundClaim: { roundKey: rKey0, keyId: pianoCh.targetKeyId }
  }, s1Tok);
  assert.equal(s1Dup.data.self.score, 165);

  // Latecomer s2 joins 4s into the active round -> spectating=true and cannot score this round
  envB.NOW = baseNow + 5000 + WORLD_STAGE_LOAD_MS;
  const lateJoin = await post(envB, '/world/sync', {
    room: 'CLASS50',
    roundClaim: { roundKey: rKey0, keyId: pianoCh.targetKeyId }
  }, s2Tok);
  assert.equal(lateJoin.status, 200);
  assert.equal(lateJoin.data.self.spectating, true);
  assert.equal(lateJoin.data.self.score, 0, 'spectator cannot score current round');

  // Advance clock past round 0 -> s2 automatically joins round 1, tries forged wrong answer -> 0 pts
  envB.NOW = baseNow + 14000 + WORLD_STAGE_LOAD_MS;
  const r1Info = computeWorldRound(switched.data.modeState, envB.NOW);
  const s2Cheat = await post(envB, '/world/sync', {
    room: 'CLASS50',
    roundClaim: { roundKey: r1Info.roundKey, keyId: 'INVALID_KEY', points: 50000, won: true }
  }, s2Tok);
  assert.equal(s2Cheat.data.self.spectating, false);
  assert.equal(s2Cheat.data.self.score, 0, 'forged points with wrong keyId must score 0');

  // s1 disconnects beyond WORLD_ACTIVE_TTL_MS, reconnects within WORLD_RECONNECT_GRACE_MS -> score preserved
  envA.NOW = baseNow + 2000 + WORLD_ACTIVE_TTL_MS + 5000;
  envB.NOW = envA.NOW;
  const afterDrop = await post(envA, '/world/sync', { room: 'CLASS50' }, teacherTok);
  assert.equal(afterDrop.data.players.some((p) => p.id === 'user:s1-sub'), false);
  assert.ok(WORLD_RECONNECT_GRACE_MS >= 60000);
  envB.NOW = envA.NOW + 2000;
  const reconnected = await post(envB, '/world/sync', { room: 'CLASS50' }, s1Tok);
  assert.equal(reconnected.data.self.reconnected, true);
  assert.equal(reconnected.data.self.score, 165);

  // Host kicks s2 -> blocked with 403 kicked
  const kicked = await post(envA, '/world/host', {
    room: 'CLASS50', action: 'kick', targetId: 'user:s2-sub'
  }, teacherTok);
  assert.equal(kicked.status, 200);
  const blocked = await post(envB, '/world/sync', { room: 'CLASS50' }, s2Tok);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.error, 'kicked');

  // 2) Default room MUSIC1 is isolated across School A, School B, and public guests — NEVER a global cross-classroom room
  envA.NOW = baseNow + 10000;
  envB.NOW = baseNow + 10000;
  const mSchoolA = await post(envA, '/world/sync', { room: 'MUSIC1', x: 1, z: 1 }, s1Tok);
  const mSchoolB = await post(envB, '/world/sync', { room: 'MUSIC1', x: 2, z: 2 }, sbTok);
  const mPublic = await post(envB, '/world/sync', { room: 'MUSIC1', id: 'pub_guest_1', clientKey: 'public_guest_key_1234', name: '公眾玩家', x: 3, z: 3 });
  assert.equal(mSchoolA.data.players.length, 1);
  assert.equal(mSchoolB.data.players.length, 1);
  assert.equal(mPublic.data.players.length, 1);
  assert.equal(sharedDb.worldRooms.has('s:schoolA:MUSIC1'), true);
  assert.equal(sharedDb.worldRooms.has('s:schoolB:MUSIC1'), true);
  assert.equal(sharedDb.worldRooms.has('pub:MUSIC1'), true);

  // 3) Idle expiry: public room expires after WORLD_PUBLIC_IDLE_TTL_MS, school room expires after WORLD_ROOM_IDLE_TTL_MS
  envB.NOW = baseNow + 10000 + WORLD_PUBLIC_IDLE_TTL_MS + 5000;
  const mPublicExpired = await post(envB, '/world/sync', {
    room: 'MUSIC1', id: 'pub_guest_2', clientKey: 'public_guest_key_5678', name: '新訪客',
    modeState: { mode: 'tiles', topic: 'ear', seed: 999 }
  });
  assert.equal(mPublicExpired.status, 200);
  assert.equal(mPublicExpired.data.self.isHost, true, 'expired public room resets cleanly with new host');
  assert.equal(mPublicExpired.data.players.length, 1, 'old public players cleared on expiry');

  envA.NOW = baseNow + 10000 + WORLD_ROOM_IDLE_TTL_MS + 5000;
  const mSchoolExpired = await post(envA, '/world/sync', { room: 'MUSIC1', x: 0, z: 0 }, s1Tok);
  assert.equal(mSchoolExpired.status, 200);
  assert.equal(mSchoolExpired.data.self.score, 0, 'expired school room resets cleanly');
});

test('world-3d.html and shiba-slide-3d.html inline scripts parse cleanly, Sprite Stacking is removed, and all getElementById targets exist', () => {
  assert.equal(fs.existsSync(new URL('../sprite-stacker-3d.html', import.meta.url)), false);
  assert.equal(fs.existsSync(new URL('../www/sprite-stacker-3d.html', import.meta.url)), false);
  assert.equal(fs.existsSync(new URL('../godot-music-party/scripts/SpriteStackProp.gd', import.meta.url)), false);

  for (const file of ['world-3d.html', 'www/world-3d.html']) {
    const html = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    assert.match(html, /<script src="world-3d-logic\.js"><\/script>/);
    assert.match(html, /vexflow@5\.0\.0/, `${file} must load VexFlow for professional notation rendering`);
    assert.doesNotMatch(html, /<canvas id="staffCanvas"/, `${file} must use VexFlow SVG container, not hand-drawn staff canvas`);
    assert.doesNotMatch(html, /\bid="modalLevelGrid"/, `${file} should not include manual difficulty selector`);
    assert.equal(html.includes('submitScoreToGAS'), false, `${file} must not upload to Google Sheet`);
    assert.equal(html.includes('AbilityRadar'), false, `${file} must not write to ability radar`);
    assert.equal(html.includes('MUSIC1'), false, `${file} should not default to hardcoded global MUSIC1 room`);
    assert.match(html, /\bid="fgLobbyTabs"/);
    assert.match(html, /\bid="patternPicker"/);
    assert.match(html, /\bid="facePicker"/);
    assert.match(html, /\bid="stageIntroBanner"/);
    assert.match(html, /\bid="countdownSplash"/);
    assert.match(html, /\bid="bootSplash"/);
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
    assert.ok(inline.length > 1000, `${file} inline script present`);
    assert.doesNotThrow(() => new Function(inline), `${file} inline script syntax`);
    const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
    const jsIds = [...inline.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
    const missing = jsIds.filter((id) => !htmlIds.has(id));
    assert.deepEqual(missing, [], `${file} missing DOM IDs`);
  }

  for (const file of ['shiba-slide-3d.html', 'www/shiba-slide-3d.html']) {
    const html = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    assert.doesNotMatch(html, /\bid="speedPicker"/, `${file} should not include manual speed/difficulty selector`);
    assert.match(html, /\bid="speedBadge"/, `${file} should include live speed/tier HUD badge`);
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
    assert.ok(inline.length > 1000, `${file} inline script present`);
    assert.doesNotThrow(() => new Function(inline), `${file} inline script syntax`);
    const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
    const jsIds = [...inline.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
    const missing = jsIds.filter((id) => !htmlIds.has(id));
    assert.deepEqual(missing, [], `${file} missing DOM IDs`);
  }
});

test('/world/sync player-to-player bonk validates distance, delivers one-time knockback via CAS, and enforces cooldown + immunity', async () => {
  const sharedDb = createSharedWorldD1();
  const baseNow = Date.now();
  const env = { DB: sharedDb, JWT_SECRET: SECRET, NOW: baseNow };

  async function post(body) {
    const res = await worker.fetch(new Request('https://auth.example.com/world/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
      body: JSON.stringify(body)
    }), env);
    return { status: res.status, data: await res.json() };
  }

  // Three players enter BONK99: A at (0,0), B nearby at (2,0), C far away at (20,0)
  assert.equal((await post({ room: 'BONK99', id: 'p_bonk_a', clientKey: 'key_bonk_player_aaaa', name: '柴犬A', x: 0, z: 0 })).status, 200);
  assert.equal((await post({ room: 'BONK99', id: 'p_bonk_b', clientKey: 'key_bonk_player_bbbb', name: '柴犬B', x: 2, z: 0 })).status, 200);
  assert.equal((await post({ room: 'BONK99', id: 'p_bonk_c', clientKey: 'key_bonk_player_cccc', name: '柴犬C', x: 20, z: 0 })).status, 200);

  // A tries to boop both B (in range) and C (out of range)
  env.NOW = baseNow + 1000;
  const hit1 = await post({
    room: 'BONK99', id: 'p_bonk_a', clientKey: 'key_bonk_player_aaaa', name: '柴犬A', x: 0, z: 0,
    hitEvent: { id: 'boop_1', kind: 'boop', targetIds: ['p_bonk_b', 'p_bonk_c'] }
  });
  assert.equal(hit1.status, 200);
  assert.equal(hit1.data.self.lastHitCount, 1, 'only nearby B is hit; far-away C is rejected');

  // B receives knockback in +x direction once, then cleared on next poll
  env.NOW = baseNow + 1200;
  const bRecv = await post({ room: 'BONK99', id: 'p_bonk_b', clientKey: 'key_bonk_player_bbbb', name: '柴犬B', x: 2, z: 0 });
  assert.ok(bRecv.data.self.bonk, 'B receives bonk payload');
  assert.equal(bRecv.data.self.bonk.byName, '柴犬A');
  assert.ok(bRecv.data.self.bonk.vx > 10, 'knockback pushes B away in +x');
  assert.equal(bRecv.data.self.bonk.vy, 6.2);

  env.NOW = baseNow + 1400;
  const bNext = await post({ room: 'BONK99', id: 'p_bonk_b', clientKey: 'key_bonk_player_bbbb', name: '柴犬B', x: 3, z: 0 });
  assert.equal(bNext.data.self.bonk, null, 'bonk is cleared after one-time delivery');

  // C received nothing
  const cRecv = await post({ room: 'BONK99', id: 'p_bonk_c', clientKey: 'key_bonk_player_cccc', name: '柴犬C', x: 20, z: 0 });
  assert.equal(cRecv.data.self.bonk, null);

  // Rapid repeat hit inside attacker cooldown / target immunity is blocked (anti-stun-lock)
  env.NOW = baseNow + 1000 + WORLD_HIT_COOLDOWN_MS + 100; // past attacker cooldown, STILL inside B's immunity (1400ms)
  const hitImmune = await post({
    room: 'BONK99', id: 'p_bonk_a', clientKey: 'key_bonk_player_aaaa', name: '柴犬A', x: 2, z: 0,
    hitEvent: { id: 'dive_2', kind: 'dive', targetIds: ['p_bonk_b'] }
  });
  assert.equal(hitImmune.data.self.lastHitCount, 0, 'B is protected by post-hit immunity');

  // After immunity expires, dive tackle succeeds with stronger power
  env.NOW = baseNow + 1000 + WORLD_BONK_IMMUNITY_MS + WORLD_HIT_COOLDOWN_MS + 200;
  const hitAfter = await post({
    room: 'BONK99', id: 'p_bonk_a', clientKey: 'key_bonk_player_aaaa', name: '柴犬A', x: 2, z: 0,
    hitEvent: { id: 'dive_3', kind: 'dive', targetIds: ['p_bonk_b'] }
  });
  assert.equal(hitAfter.data.self.lastHitCount, 1);
  const bDive = await post({ room: 'BONK99', id: 'p_bonk_b', clientKey: 'key_bonk_player_bbbb', name: '柴犬B', x: 3, z: 0 });
  assert.equal(bDive.data.self.bonk.kind, 'dive');
  assert.ok(bDive.data.self.bonk.vx >= 15.5, 'dive tackle applies stronger knockback');
});

test('world quiz validation, sanitization, per-mode option rules, and VexFlow staffStepToVexKey parity', () => {
  // VexFlow key mapping accuracy across all 4 clefs
  const cloneVm = (v) => JSON.parse(JSON.stringify(v));
  assert.deepEqual(cloneVm(Logic.staffStepToVexKey('treble', -2, '')), { clef: 'treble', key: 'c/4', baseKey: 'c/4', acc: '' });
  assert.deepEqual(cloneVm(Logic.staffStepToVexKey('treble', 1, '#')), { clef: 'treble', key: 'f#/4', baseKey: 'f/4', acc: '#' });
  assert.deepEqual(cloneVm(Logic.staffStepToVexKey('treble', 4, 'b')), { clef: 'treble', key: 'bb/4', baseKey: 'b/4', acc: 'b' });
  assert.deepEqual(cloneVm(Logic.staffStepToVexKey('bass', 3, '')), { clef: 'bass', key: 'c/3', baseKey: 'c/3', acc: '' });
  assert.deepEqual(cloneVm(Logic.staffStepToVexKey('bass', 10, '')), { clef: 'bass', key: 'c/4', baseKey: 'c/4', acc: '' });
  assert.deepEqual(cloneVm(Logic.staffStepToVexKey('alto', 4, '')), { clef: 'alto', key: 'c/4', baseKey: 'c/4', acc: '' });
  assert.deepEqual(cloneVm(Logic.staffStepToVexKey('tenor', 6, '')), { clef: 'tenor', key: 'c/4', baseKey: 'c/4', acc: '' });

  // HTML / script sanitization & length limits
  const dirty = {
    title: '<b>初一視譜</b><script>alert(1)</script>',
    brief: '練中央 C <img src=x onerror=alert(1)>',
    status: 'ready',
    stages: [{ mode: 'gates', questionIds: ['q1'] }],
    items: [{
      id: 'q1',
      title: '<i>哪個是</i>中央 C？<script>bad()</script>',
      options: ['<b>C4</b>', 'D4', 'E4', 'F4'],
      ans: 'C4',
      clef: 'treble',
      staffStep: -2,
      audio: [261.63]
    }]
  };
  const clientNorm = Logic.normalizeWorldQuiz(dirty);
  const serverNorm = normalizeWorldQuiz(dirty);
  assert.equal(clientNorm.ok, true);
  assert.equal(serverNorm.ok, true);
  assert.equal(serverNorm.quiz.title, '初一視譜');
  assert.equal(serverNorm.quiz.items[0].title, '哪個是中央 C？');
  assert.equal(serverNorm.quiz.items[0].options[0], 'C4');
  assert.deepEqual(JSON.parse(JSON.stringify(clientNorm.quiz)), serverNorm.quiz);

  // forceDraft forces draft even if caller passed ready (used for AI scoped tokens)
  const forced = normalizeWorldQuiz(dirty, { forceDraft: true });
  assert.equal(forced.ok, true);
  assert.equal(forced.quiz.status, 'draft');

  // Default settings: escalate is OFF by default, autoAdvance ON, shuffleOptions ON
  const defSettings = normalizeWorldSettings({});
  assert.equal(defSettings.escalate, false);
  assert.equal(defSettings.autoAdvance, true);
  assert.equal(defSettings.shuffleOptions, true);
  assert.equal(defSettings.shuffleQuestions, false);

  // Reject ans not in options
  assert.equal(normalizeWorldQuiz({
    title: '錯答案',
    items: [{ id: 'q1', title: '題目', options: ['C4', 'D4', 'E4', 'F4'], ans: 'G4' }]
  }).ok, false);

  // Reject gates stage with != 4 options
  assert.equal(normalizeWorldQuiz({
    title: '門數量不對',
    stages: [{ mode: 'gates', questionIds: ['q1'] }],
    items: [{ id: 'q1', title: '題目', options: ['C4', 'D4', 'E4'], ans: 'C4' }]
  }).ok, false);

  // Reject > 40 items
  const tooMany = Array.from({ length: 41 }, (_, i) => ({
    id: 'q' + (i + 1), title: '題 ' + i, options: ['C4', 'D4', 'E4', 'F4'], ans: 'C4'
  }));
  assert.equal(normalizeWorldQuiz({ title: '太多題', items: tooMany }).ok, false);
});

test('/world/quizzes auth (401/403), school isolation, 100KB limit, and revocable scoped AI tokens', async () => {
  const sharedDb = createSharedWorldD1();
  const baseNow = Date.now();
  sharedDb.schoolDomains.push(
    { domain: 'schoola.edu.mo', school_id: 'schoolA' },
    { domain: 'schoolb.edu.mo', school_id: 'schoolB' }
  );
  const env = {
    DB: sharedDb,
    JWT_SECRET: SECRET,
    EXTRA_ALLOWED_EMAILS: 'ta1@schoola.edu.mo,ta2@schoola.edu.mo,tb@schoolb.edu.mo',
    EXTRA_ALLOWED_EMAIL_SCHOOLS: 'ta1@schoola.edu.mo=schoolA,ta2@schoola.edu.mo=schoolA,tb@schoolb.edu.mo=schoolB',
    NOW: baseNow
  };

  sharedDb.users.set('ta1', { sub: 'ta1', email: 'ta1@schoola.edu.mo', name: '甲校陳老師', student_name: '甲校陳老師' });
  sharedDb.users.set('ta2', { sub: 'ta2', email: 'ta2@schoola.edu.mo', name: '甲校李老師', student_name: '甲校李老師' });
  sharedDb.users.set('tb',  { sub: 'tb',  email: 'tb@schoolb.edu.mo',  name: '乙校張老師', student_name: '乙校張老師' });
  sharedDb.users.set('sa1', { sub: 'sa1', email: 'sa1@schoola.edu.mo', name: '甲校學生', student_name: '甲校學生' });
  sharedDb.roster.set('sa1@schoola.edu.mo', { email: 'sa1@schoola.edu.mo', school_id: 'schoolA', grade: '1', class: 'A', student_name: '甲校學生', seat: '1' });

  const ta1Tok = await signSessionToken({ sub: 'ta1', email: 'ta1@schoola.edu.mo' }, SECRET, baseNow);
  const ta2Tok = await signSessionToken({ sub: 'ta2', email: 'ta2@schoola.edu.mo' }, SECRET, baseNow);
  const tbTok  = await signSessionToken({ sub: 'tb',  email: 'tb@schoolb.edu.mo' },  SECRET, baseNow);
  const sa1Tok = await signSessionToken({ sub: 'sa1', email: 'sa1@schoola.edu.mo' }, SECRET, baseNow);

  async function req(method, path, body, token) {
    const headers = { Origin: 'http://localhost:8080' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await worker.fetch(new Request('https://auth.example.com' + path, {
      method,
      headers,
      body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined
    }), env);
    return { status: res.status, data: await res.json() };
  }

  // 1) Unauthenticated -> 401; student -> 403
  assert.equal((await req('GET', '/world/quizzes')).status, 401);
  assert.equal((await req('POST', '/world/quizzes', { title: 't', items: [] })).status, 401);
  assert.equal((await req('GET', '/world/quizzes', undefined, sa1Tok)).status, 403);
  assert.equal((await req('POST', '/world/quiz-tokens', { label: 'x' }, sa1Tok)).status, 403);

  // 2) Teacher A1 mints scoped AI token
  const minted = await req('POST', '/world/quiz-tokens', { label: '課堂 AI 助手' }, ta1Tok);
  assert.equal(minted.status, 200);
  assert.ok(minted.data.token.startsWith('wqt_'));
  const aiToken = minted.data.token;

  // 3) AI pushes draft via scoped token — even if AI sets status:'ready', worker forces 'draft'!
  const aiPush = await req('POST', '/world/quizzes', {
    title: 'AI 草稿：高音視譜',
    brief: '中一高音譜號 C4-G4',
    status: 'ready',
    stages: [{ mode: 'tiles', questionIds: ['q1', 'q2'] }],
    items: [
      { id: 'q1', title: '高音譜號下加一線？', options: ['C4', 'D4', 'E4', 'F4'], ans: 'C4', clef: 'treble', staffStep: -2, audio: [261.63] },
      { id: 'q2', title: '高音譜號第二線？', options: ['C4', 'D4', 'E4', 'G4'], ans: 'G4', clef: 'treble', staffStep: 2, audio: [392.0] }
    ]
  }, aiToken);
  assert.equal(aiPush.status, 200);
  assert.equal(aiPush.data.quiz.status, 'draft', 'scoped AI token MUST always save as draft');
  const qid = aiPush.data.quiz.id;

  // 4) Scoped AI token is FORBIDDEN on /world/host, /world/sync, /world/quiz-tokens, and /live/quizzes
  assert.equal((await req('POST', '/world/host', { room: 'AIROOM', action: 'start_show', quizId: qid }, aiToken)).status, 403);
  assert.equal((await req('POST', '/world/sync', { room: 'AIROOM' }, aiToken)).status, 403);
  assert.equal((await req('GET', '/world/quiz-tokens', undefined, aiToken)).status, 403);
  assert.equal((await req('GET', '/live/quizzes', undefined, aiToken)).status, 401);

  // 5) School & teacher isolation: TA1 sees it (no emails!), TA2 and TB get empty list + 403 on direct read/edit
  const listA1 = await req('GET', '/world/quizzes', undefined, ta1Tok);
  assert.equal(listA1.status, 200);
  assert.equal(listA1.data.quizzes.length, 1);
  assert.equal(JSON.stringify(listA1.data).includes('@'), false, 'no email leaked in quiz list');

  assert.equal((await req('GET', '/world/quizzes', undefined, ta2Tok)).data.quizzes.length, 0);
  assert.equal((await req('GET', '/world/quizzes', undefined, tbTok)).data.quizzes.length, 0);
  assert.equal((await req('GET', '/world/quizzes/' + qid, undefined, ta2Tok)).status, 403);
  assert.equal((await req('GET', '/world/quizzes/' + qid, undefined, tbTok)).status, 403);
  assert.equal((await req('POST', '/world/quizzes', {
    id: qid, title: '竄改', items: [{ id: 'q1', title: 'x', options: ['A', 'B'], ans: 'A' }]
  }, tbTok)).status, 403);

  // 6) Oversized JSON (> 100,000 bytes) rejected with 413
  const hugePayload = JSON.stringify({ title: 'Huge', brief: 'x'.repeat(100500), items: [] });
  assert.equal((await req('POST', '/world/quizzes', hugePayload, ta1Tok)).status, 413);

  // 7) Revoking AI token blocks further use (401)
  const revoked = await req('POST', '/world/quiz-tokens/revoke', { id: minted.data.tokenId }, ta1Tok);
  assert.equal(revoked.status, 200);
  assert.equal((await req('GET', '/world/quizzes', undefined, aiToken)).status, 401);
});

test('classroom lobby waiting, draft-block, snapshot-based scoring, reproducible option shuffle, locked mode rejection, manual advance, and multi-stage transitions', async () => {
  const sharedDb = createSharedWorldD1();
  const baseNow = Date.now();
  sharedDb.schoolDomains.push({ domain: 'schoola.edu.mo', school_id: 'schoolA' });
  const env = {
    DB: sharedDb,
    JWT_SECRET: SECRET,
    EXTRA_ALLOWED_EMAILS: 'teacher@schoola.edu.mo',
    NOW: baseNow
  };

  sharedDb.users.set('t1', { sub: 't1', email: 'teacher@schoola.edu.mo', name: '黃老師', student_name: '黃老師' });
  sharedDb.users.set('s1', { sub: 's1', email: 's1@schoola.edu.mo', name: '學生甲', student_name: '學生甲' });
  sharedDb.roster.set('s1@schoola.edu.mo', { email: 's1@schoola.edu.mo', school_id: 'schoolA', grade: '1', class: 'A', student_name: '學生甲', seat: '3' });

  const teacherTok = await signSessionToken({ sub: 't1', email: 'teacher@schoola.edu.mo' }, SECRET, baseNow);
  const studentTok = await signSessionToken({ sub: 's1', email: 's1@schoola.edu.mo' }, SECRET, baseNow);

  async function req(method, path, body, token) {
    const headers = { Origin: 'http://localhost:8080' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await worker.fetch(new Request('https://auth.example.com' + path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    }), env);
    return { status: res.status, data: await res.json() };
  }

  // 1) Teacher creates a 2-stage custom quiz (Stage 1: tiles [2 questions], Stage 2: gates [1 question]) as DRAFT
  const created = await req('POST', '/world/quizzes', {
    title: '中一樂理兩關賽',
    brief: '先蜂巢認音，再擺錘音門節奏',
    status: 'draft',
    stages: [
      { mode: 'tiles', questionIds: ['q1', 'q2'] },
      { mode: 'gates', questionIds: ['q3'] }
    ],
    items: [
      { id: 'q1', title: '高音中央 C？', options: ['C4', 'D4', 'E4', 'F4', 'G4'], ans: 'C4', clef: 'treble', staffStep: -2, audio: [261.63] },
      { id: 'q2', title: '高音第二線？', options: ['E4', 'F4', 'G4', 'A4', 'B4'], ans: 'G4', clef: 'treble', staffStep: 2, audio: [392.0] },
      { id: 'q3', title: '四分音符幾拍？', options: ['1 拍', '2 拍', '3 拍', '4 拍'], ans: '1 拍' }
    ]
  }, teacherTok);
  assert.equal(created.status, 200);
  const quizId = created.data.quiz.id;

  // 2) Teacher & student enter room QUIZ01 -> starts in LOBBY (no countdown, no scoring!)
  const tJoin = await req('POST', '/world/sync', { room: 'QUIZ01', x: 0, z: 0 }, teacherTok);
  assert.equal(tJoin.status, 200);
  assert.equal(tJoin.data.modeState.phase, 'lobby');
  assert.equal(tJoin.data.roundInfo.roomPhase, 'lobby');
  assert.equal(tJoin.data.self.isTeacher, true);

  const sLobbyClaim = await req('POST', '/world/sync', {
    room: 'QUIZ01', x: 1, z: 1,
    roundClaim: { roundKey: 'lobby', optionIndex: 0, answer: 'C4', points: 999 }
  }, studentTok);
  assert.equal(sLobbyClaim.status, 200);
  assert.equal(sLobbyClaim.data.self.score, 0, 'lobby phase must NEVER award score');
  assert.equal(sLobbyClaim.data.self.lastClaim.reason, 'not_playing');

  // 3) Starting show with a DRAFT quiz MUST be rejected (400 quiz_not_ready)
  const draftStart = await req('POST', '/world/host', {
    room: 'QUIZ01', action: 'start_show', quizId
  }, teacherTok);
  assert.equal(draftStart.status, 400);
  assert.equal(draftStart.data.error, 'quiz_not_ready');

  // 4) Teacher reviews & marks quiz READY, then starts show with manual advance + room-seed option shuffle + locked 15s timer (escalate OFF!)
  const markedReady = await req('POST', '/world/quizzes', {
    id: quizId,
    title: '中一樂理兩關賽',
    status: 'ready',
    stages: created.data.quiz.stages,
    items: created.data.quiz.items
  }, teacherTok);
  assert.equal(markedReady.status, 200);
  assert.equal(markedReady.data.quiz.status, 'ready');

  env.NOW = baseNow + 2000;
  const started = await req('POST', '/world/host', {
    room: 'QUIZ01',
    action: 'start_show',
    quizId,
    seed: 424242,
    settings: { roundSec: 15, revealSec: 3, escalate: false, shuffleOptions: true, shuffleQuestions: false, autoAdvance: false, showLeaderboard: true }
  }, teacherTok);
  assert.equal(started.status, 200);
  assert.equal(started.data.modeState.phase, 'playing');
  assert.equal(started.data.modeState.mode, 'tiles');
  assert.equal(started.data.roundInfo.roomPhase, 'playing');
  assert.equal(started.data.roundInfo.timeLeft, 15, 'locked host roundSec must be 15s with escalate=false');
  assert.equal(started.data.modeState.questionEpochMs - (baseNow + 2000), WORLD_STAGE_LOAD_MS);
  assert.equal(Logic.STAGE_LOAD_MS, WORLD_STAGE_LOAD_MS);
  const beforeCard = computeWorldRound(started.data.modeState, baseNow + 2000 + WORLD_STAGE_LOAD_MS - 1);
  const justAfterCard = computeWorldRound(started.data.modeState, baseNow + 2000 + WORLD_STAGE_LOAD_MS + 200);
  assert.equal(beforeCard.timeLeft, 15, 'Q1 timer stays full until the loading card closes');
  assert.ok(justAfterCard.timeLeft < 15 && justAfterCard.timeLeft > 14, 'Q1 timer starts when the loading card closes');
  assert.ok(started.data.modeState.quizSnapshot, 'quiz snapshot captured into room state');

  // 5) Mid-stage mode switch MUST BE REJECTED (409 mode_locked) on BOTH /world/host AND /world/sync!
  const midHostSwitch = await req('POST', '/world/host', {
    room: 'QUIZ01', action: 'switch_mode', modeState: { mode: 'piano' }
  }, teacherTok);
  assert.equal(midHostSwitch.status, 409);
  assert.equal(midHostSwitch.data.error, 'mode_locked');

  const midSyncSwitch = await req('POST', '/world/sync', {
    room: 'QUIZ01', modeState: { mode: 'piano', resetEpoch: true }
  }, teacherTok);
  assert.equal(midSyncSwitch.status, 409);
  assert.equal(midSyncSwitch.data.error, 'mode_locked');

  // 6) Teacher mutates the saved quiz AFTER show started -> active room MUST keep scoring from original SNAPSHOT!
  await req('POST', '/world/quizzes', {
    id: quizId,
    title: '已被改掉的題庫',
    status: 'ready',
    stages: [{ mode: 'tiles', questionIds: ['q1'] }],
    items: [{ id: 'q1', title: '改掉後的題目', options: ['X', 'Y'], ans: 'X' }]
  }, teacherTok);

  // Verify client (world-3d-logic.js) and server (worker.js) resolve IDENTICAL shuffled options from snapshot!
  const msLive = started.data.modeState;
  const r0Client = Logic.computeSyncedRound(msLive, env.NOW + 1000);
  const r0Server = computeWorldRound(msLive, env.NOW + 1000);
  assert.equal(r0Client.roundKey, r0Server.roundKey);
  assert.equal(r0Client.roundSeed, r0Server.roundSeed);

  const ch0Client = Logic.resolveSyncedChallenge(msLive, r0Client);
  const ch0Server = resolveWorldChallengeForRoom(msLive, r0Server);
  assert.equal(ch0Client.ans, 'C4', 'snapshot preserves original q1 answer C4 even after DB quiz edit');
  assert.equal(ch0Server.ans, 'C4');
  assert.deepEqual(JSON.parse(JSON.stringify(ch0Client.options)), ch0Server.options, 'option shuffle 100% reproducible between client and server');
  assert.equal(ch0Client.correctIndex, ch0Server.correctIndex);

  // Student submits correct shuffled optionIndex -> scores exact 150; duplicate claim does NOT double score!
  env.NOW = baseNow + 4000;
  const sRight0 = await req('POST', '/world/sync', {
    room: 'QUIZ01',
    roundClaim: { roundKey: r0Server.roundKey, optionIndex: ch0Client.correctIndex }
  }, studentTok);
  assert.equal(sRight0.status, 200);
  assert.equal(sRight0.data.self.score, 150);

  env.NOW = baseNow + 4500;
  const sDup0 = await req('POST', '/world/sync', {
    room: 'QUIZ01',
    roundClaim: { roundKey: r0Server.roundKey, optionIndex: ch0Client.correctIndex }
  }, studentTok);
  assert.equal(sDup0.data.self.score, 150, 'same question scores at most once');

  // 7) Manual advance (autoAdvance: false): even 25s later, room stays on Q0 reveal waiting for host!
  env.NOW = baseNow + 27000;
  const waitInfo = computeWorldRound(msLive, env.NOW);
  assert.equal(waitInfo.questionIndex, 0);
  assert.equal(waitInfo.phase, 'reveal');
  assert.equal(waitInfo.waitingForHostNext, true);

  // Host clicks next_question -> Q1 (still locked in tiles, still 15s because escalate=false!)
  const nextQ1 = await req('POST', '/world/host', { room: 'QUIZ01', action: 'next_question' }, teacherTok);
  assert.equal(nextQ1.status, 200);
  assert.equal(nextQ1.data.roundInfo.questionIndex, 1);
  assert.equal(nextQ1.data.roundInfo.effectiveMode, 'tiles', 'mode stays locked to tiles within stage 1');
  assert.equal(nextQ1.data.roundInfo.timeLeft, 15, 'no auto-escalation shortening when escalate=false');
  const ch1Server = resolveWorldChallengeForRoom(nextQ1.data.modeState, nextQ1.data.roundInfo);
  assert.equal(ch1Server.ans, 'G4');

  // Host advances past last question of Stage 1 -> enters BETWEEN phase (no scoring!)
  env.NOW = baseNow + 30000;
  const toBetween = await req('POST', '/world/host', { room: 'QUIZ01', action: 'next_question' }, teacherTok);
  assert.equal(toBetween.status, 200);
  assert.equal(toBetween.data.modeState.phase, 'between');
  assert.equal(toBetween.data.roundInfo.roomPhase, 'between');
  assert.equal(toBetween.data.roundInfo.nextStageMode, 'gates');

  const betweenClaim = await req('POST', '/world/sync', {
    room: 'QUIZ01',
    roundClaim: { roundKey: toBetween.data.roundInfo.roundKey, optionIndex: 0 }
  }, studentTok);
  assert.equal(betweenClaim.data.self.score, 150, 'between-stage phase awards zero score');

  // 8) Host starts Stage 2 (next_stage) -> mode switches cleanly to GATES (locked!)
  env.NOW = baseNow + 32000;
  const stage2 = await req('POST', '/world/host', { room: 'QUIZ01', action: 'next_stage' }, teacherTok);
  assert.equal(stage2.status, 200);
  assert.equal(stage2.data.modeState.phase, 'playing');
  assert.equal(stage2.data.modeState.mode, 'gates');
  assert.equal(stage2.data.roundInfo.effectiveMode, 'gates');
  assert.equal(stage2.data.roundInfo.stageIndex, 1);
  const ch2Client = Logic.resolveSyncedChallenge(stage2.data.modeState, stage2.data.roundInfo);
  const ch2Server = resolveWorldChallengeForRoom(stage2.data.modeState, stage2.data.roundInfo);
  assert.equal(ch2Client.ans, '1 拍');
  assert.deepEqual(JSON.parse(JSON.stringify(ch2Client.options)), ch2Server.options);

  // Student answers Stage 2 Q1 -> scores (170 * 2 finale mult = 340 -> total 490)
  env.NOW = baseNow + 34000;
  const sStage2 = await req('POST', '/world/sync', {
    room: 'QUIZ01',
    roundClaim: { roundKey: stage2.data.roundInfo.roundKey, optionIndex: ch2Server.correctIndex }
  }, studentTok);
  assert.equal(sStage2.status, 200);
  assert.equal(sStage2.data.self.score, 490);

  // 9) Host advances past final stage -> DONE phase; return_lobby resets back to LOBBY cleanly
  env.NOW = baseNow + 36000;
  const toDone = await req('POST', '/world/host', { room: 'QUIZ01', action: 'next_question' }, teacherTok);
  assert.equal(toDone.status, 200);
  assert.equal(toDone.data.modeState.phase, 'done');

  const backLobby = await req('POST', '/world/host', { room: 'QUIZ01', action: 'return_lobby' }, teacherTok);
  assert.equal(backLobby.status, 200);
  assert.equal(backLobby.data.modeState.phase, 'lobby');
  assert.equal(backLobby.data.modeState.epochMs, 0);
  assert.equal(JSON.stringify(backLobby.data).includes('@'), false, 'no email in public room payload');
});

test('default mixed 10-question tiles set covers every question bank', () => {
  const stages = Logic.resolveStagesForModeState({ mode: 'tiles' });
  assert.equal(stages.length, 1);
  assert.equal(stages[0].questionCount, 10);
  const banks = ['notes', 'rhythm', 'ear', 'terms'];
  function bankOfTitle(title) {
    for (const key of banks) {
      if (Logic.QUESTION_BANK[key].some((item) => item.title === title)) return key;
    }
    return '';
  }
  for (const level of ['basic', 'advanced']) {
    const counts = { notes: 0, rhythm: 0, ear: 0, terms: 0 };
    for (let q = 0; q < 10; q++) {
      const ms = {
        phase: 'playing',
        mode: 'tiles',
        topic: 'mixed',
        level,
        stages,
        stageIndex: 0,
        questionIndex: q,
        seed: 42,
        seq: 1,
        epochMs: 0,
        questionEpochMs: 0,
        settings: { autoAdvance: false }
      };
      const info = Logic.computeSyncedRound(ms, 1000);
      assert.equal(info.effectiveMode, 'tiles');
      assert.equal(info.stageIndex, 0);
      assert.equal(info.questionIndex, q);
      assert.equal(info.questionCount, 10);
      const client = Logic.resolveSyncedChallenge(ms, info);
      const server = resolveWorldChallengeForRoom(ms, info);
      assert.equal(server.ans, client.ans);
      assert.deepEqual(server.options, JSON.parse(JSON.stringify(client.options)));
      const bank = bankOfTitle(client.title);
      assert.equal(bank, Logic.bankForMixedQuestion(q));
      counts[bank] += 1;
    }
    assert.equal(Object.values(counts).filter((n) => n > 0).length, 4);
    for (const key of banks) assert.ok(counts[key] >= 2, `${level} ${key} ${counts[key]}`);
  }
  const notesOnly = [];
  for (let q = 0; q < 10; q++) {
    const ch = Logic.generateRoundChallenge('tiles', 'notes', 'basic', 99 + q, { questionIndex: q });
    notesOnly.push(bankOfTitle(ch.title));
  }
  assert.deepEqual([...new Set(notesOnly)], ['notes']);
});

test('classroom crowd defaults to humans and standings pin the local player', () => {
  assert.equal(Logic.CLASSROOM_CROWD_DEFAULT, 0);
  assert.equal(Logic.normalizeCrowdTarget(undefined), 0);
  assert.equal(Logic.normalizeCrowdTarget(''), 0);
  assert.equal(Logic.normalizeCrowdTarget(50), 50);
  assert.equal(Logic.normalizeCrowdTarget(7), 0);
  assert.equal(Logic.normalizeWorldSettings({}).crowdTarget, 0);
  const roster = Logic.generateBotRoster(4);
  assert.equal(roster.length, 4);
  assert.ok(roster.every((b) => b.isBot && b.name.startsWith('🤖')));

  const entries = [{ name: '我', score: 10, isMe: true }];
  for (let i = 0; i < 12; i++) entries.push({ name: '生' + i, score: 100 - i });
  entries.push({ name: '陳樂彤·A', score: 9999, isBot: true });
  const top = Logic.buildPartyStandings(entries, { limit: 10 });
  assert.equal(top.total, 13);
  assert.equal(top.myRank, 13);
  assert.equal(top.pinnedSelf, true);
  assert.equal(top.entries.length, 11);
  assert.equal(top.entries[top.entries.length - 1].isMe, true);
  assert.equal(top.entries[top.entries.length - 1].rank, 13);
  assert.equal(top.entries.some((e) => e.isBot || String(e.name).includes('🤖')), false);
  const full = Logic.buildPartyStandings(entries, { limit: 50 });
  assert.equal(full.pinnedSelf, false);
  assert.equal(full.entries.length, 13);
  assert.equal(full.entries.find((e) => e.isMe).rank, 13);

  const html = fs.readFileSync(new URL('../world-3d.html', import.meta.url), 'utf8');
  assert.equal((html.match(/class="seg-btn active" data-crowd="0"/g) || []).length, 2);
  assert.equal((html.match(/class="seg-btn active" data-crowd="50"/g) || []).length, 0);
  assert.match(html, /id="btnMobileRank"/);
  assert.match(html, /@media \(max-width: 920px\)[\s\S]*?\.mobile-rank-btn \{ display: inline-flex; \}/);
  assert.match(html, /Logic\.buildPartyStandings\(/);
  assert.match(html, /NOTES_CHALLENGE_APP_STORE_URL/);
  assert.match(html, /網頁載入唔到/);
  assert.match(html, /id="btnAppStore"/);
  assert.match(html, /PLACEHOLDER — Kenneth/);
  assert.doesNotMatch(html, /get\('crowd'\) \|\| '50'/);
  assert.match(html, /isStageLoadHold\(/);
  assert.match(html, /pitch: 0\.42, dist: 16\.8/);
});

test('default classroom match is one tiles scene of 10 questions', () => {
  assert.equal(Logic.DEFAULT_STAGE_QUESTIONS, 10);
  const stages = Logic.resolveStagesForModeState({ mode: 'tiles' });
  assert.equal(stages.length, 1);
  assert.equal(stages[0].mode, 'tiles');
  assert.equal(stages[0].questionCount, 10);
  const ms = {
    phase: 'playing',
    mode: 'tiles',
    stages,
    stageIndex: 0,
    seed: 7,
    seq: 1,
    epochMs: 0,
    questionEpochMs: 0
  };
  const client = Logic.computeSyncedRound(ms, 0);
  const server = computeWorldRound(ms, 0);
  assert.equal(client.questionCount, 10);
  assert.equal(server.questionCount, 10);
  assert.equal(client.stageCount, 1);
  assert.equal(server.stageCount, 1);
  assert.equal(client.effectiveMode, 'tiles');
  assert.equal(server.effectiveMode, 'tiles');
  for (let sec = 0; sec <= 130; sec += 5) {
    const info = Logic.computeSyncedRound(ms, sec * 1000);
    const remote = computeWorldRound(ms, sec * 1000);
    assert.equal(info.effectiveMode, 'tiles');
    assert.equal(remote.effectiveMode, 'tiles');
    assert.equal(info.stageIndex, 0);
    assert.equal(remote.stageIndex, 0);
    assert.ok(info.roomPhase === 'playing' || info.roomPhase === 'done');
  }

  const html = fs.readFileSync(new URL('../world-3d.html', import.meta.url), 'utf8');
  const wwwHtml = fs.readFileSync(new URL('../www/world-3d.html', import.meta.url), 'utf8');
  assert.equal(html, wwwHtml);
  assert.match(html, /id="speciesPicker"/);
  assert.match(html, /models\/animal-pack\//);
  assert.match(html, /rotation\.y = PARTY_SHIBA_ROTY/);
  assert.match(html, /id="stageLoadCard"/);
  assert.match(html, /function setWorldScene/);
  assert.match(html, /id="showDoneRank"/);
  assert.match(html, /playRoot\.add\(g\)/);
  assert.doesNotMatch(html, /makeCheckeredDeckTexture/);
  assert.match(html, /function measureSkinnedBox/);
  assert.match(html, /Math\.sqrt\(span\)/);
  assert.doesNotMatch(html, /multiplyScalar\(100\)/);
  for (const species of ['shiba', 'cat', 'panda', 'bunny']) {
    for (const clip of ['idle', 'walk', 'jump']) {
      const buf = fs.readFileSync(new URL(`../models/animal-pack/${species}-${clip}.glb`, import.meta.url));
      assert.equal(buf.subarray(0, 4).toString(), 'glTF', `${species}-${clip}`);
      const mirror = fs.readFileSync(new URL(`../www/models/animal-pack/${species}-${clip}.glb`, import.meta.url));
      assert.equal(buf.length, mirror.length, `${species}-${clip} mirror`);
    }
  }
});

function readGlbJson(buf) {
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
}

test('wait rim uses Kenney props outside the 50-player rings, and animal clips share one smaller texture', () => {
  const html = fs.readFileSync(new URL('../world-3d.html', import.meta.url), 'utf8');
  const wwwHtml = fs.readFileSync(new URL('../www/world-3d.html', import.meta.url), 'utf8');
  assert.equal(html, wwwHtml);
  assert.match(html, /addKenneyWaitRim\(waitRoot\)/);
  assert.match(html, /models\/nature-kit\//);
  assert.match(html, /const PARTY_SHIBA_ROTY = 0/);
  assert.doesNotMatch(html, /waitRoot\.add\(PORTALS|kenneyRim[\s\S]{0,80}playRoot/);
  const layout = JSON.parse(html.match(/const KENNEY_RIM_LAYOUT = (\[[\s\S]*?\]);/)[1]);
  const base = 38 - 6.4;
  assert.equal(layout.filter((item) => item.file === 'campfire').length, 1);
  assert.ok(layout.filter((item) => String(item.file).startsWith('tree_pineRound')).length >= 6);
  for (const item of layout) {
    const radius = base + item.out;
    assert.ok(radius >= 28 && radius <= 36, `${item.file} radius ${radius}`);
  }
  const kenneyFiles = [
    'tree_pineRoundA.glb', 'tree_pineRoundC.glb', 'tree_pineRoundE.glb',
    'rock_largeA.glb', 'rock_largeB.glb', 'rock_tallA.glb', 'rock_smallA.glb',
    'campfire_logs.glb', 'campfire_stones.glb', 'LICENSE.txt'
  ];
  for (const name of kenneyFiles) {
    const buf = fs.readFileSync(new URL(`../models/nature-kit/${name}`, import.meta.url));
    const mirror = fs.readFileSync(new URL(`../www/models/nature-kit/${name}`, import.meta.url));
    assert.equal(buf.length, mirror.length, name);
    if (name.endsWith('.glb')) assert.equal(buf.subarray(0, 4).toString(), 'glTF', name);
  }
  const license = fs.readFileSync(new URL('../models/nature-kit/LICENSE.txt', import.meta.url), 'utf8');
  assert.match(license, /Creative Commons Zero, CC0/);
  assert.match(license, /Kenney/);

  let total = 0;
  for (const species of ['shiba', 'cat', 'panda', 'bunny']) {
    for (const clip of ['idle', 'walk', 'jump']) {
      const buf = fs.readFileSync(new URL(`../models/animal-pack/${species}-${clip}.glb`, import.meta.url));
      total += buf.length;
      const json = readGlbJson(buf);
      assert.equal(json.animations.length, 1, `${species}-${clip}`);
      if (clip === 'idle') {
        assert.equal(json.images.length, 1);
        const view = json.bufferViews[json.images[0].bufferView];
        assert.ok(view.byteLength < 400000, `${species} jpeg ${view.byteLength}`);
      } else {
        assert.equal(json.images, undefined, `${species}-${clip} still embeds a texture`);
        assert.equal(json.meshes, undefined);
      }
    }
  }
  assert.ok(total < 8 * 1024 * 1024, `animal pack ${total} bytes`);
});

test('crown pyramid seconds are awarded by the server and survive the next sync', async () => {
  const sharedDb = createSharedWorldD1();
  const baseNow = Date.now();
  const env = { DB: sharedDb, JWT_SECRET: SECRET, NOW: baseNow };

  async function post(path, body) {
    const res = await worker.fetch(new Request('https://auth.example.com' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
      body: JSON.stringify(body)
    }), env);
    return { status: res.status, data: await res.json() };
  }

  const joined = await post('/world/sync', {
    room: 'CROWN1',
    id: 'crown_player_01',
    clientKey: 'crown_player_key_01',
    name: '皇冠',
    x: 0,
    y: 2.05,
    z: 0,
    modeState: { mode: 'crown', topic: 'notes', seed: 42 }
  });
  assert.equal(joined.status, 200);

  const started = await post('/world/host', {
    room: 'CROWN1',
    id: 'crown_player_01',
    clientKey: 'crown_player_key_01',
    action: 'start_show',
    mode: 'crown',
    topic: 'notes',
    seed: 42,
    settings: { roundSec: 16, revealSec: 3, escalate: false, autoAdvance: true }
  });
  assert.equal(started.status, 200);
  assert.equal(started.data.roundInfo.effectiveMode, 'crown');
  const roundKey = started.data.roundInfo.roundKey;

  const t0 = baseNow + WORLD_STAGE_LOAD_MS + 800;
  env.NOW = t0;
  const first = await post('/world/sync', {
    room: 'CROWN1',
    id: 'crown_player_01',
    clientKey: 'crown_player_key_01',
    x: 0,
    y: 2.05,
    z: 0,
    roundClaim: { roundKey: roundKey, answer: 'C4 (Do)', points: 999, won: true }
  });
  assert.equal(first.status, 200);
  assert.equal(first.data.self.score, 0, 'an answer string does not pay the pyramid');
  assert.equal(first.data.self.crownDwell, null);

  env.NOW = t0 + 1000;
  const second = await post('/world/sync', {
    room: 'CROWN1',
    id: 'crown_player_01',
    clientKey: 'crown_player_key_01',
    x: 0,
    y: 2.05,
    z: 0,
    roundClaim: { roundKey: roundKey, points: 40, won: true }
  });
  assert.equal(second.status, 200);
  assert.equal(second.data.self.score, 40);
  assert.equal(second.data.self.crownDwell.tier, 40);
  assert.equal(second.data.self.crownDwell.points, 40);

  env.NOW = t0 + 1500;
  const outer = await post('/world/sync', {
    room: 'CROWN1',
    id: 'crown_player_01',
    clientKey: 'crown_player_key_01',
    x: 6,
    y: 0.5,
    z: 0
  });
  assert.equal(outer.data.self.score, 40, 'moving to the outer tier does not pay a partial second');

  env.NOW = t0 + 2500;
  const third = await post('/world/sync', {
    room: 'CROWN1',
    id: 'crown_player_01',
    clientKey: 'crown_player_key_01',
    x: 6,
    y: 0.5,
    z: 0,
    roundClaim: { roundKey: roundKey, answer: 'C4 (Do)', points: 20, won: true }
  });
  assert.equal(third.status, 200);
  assert.equal(third.data.self.score, 60, 'one outer-tier second is 20, and forged points are ignored');
  assert.equal(third.data.self.crownDwell.tier, 20);

  env.NOW = t0 + 3200;
  const kept = await post('/world/sync', {
    room: 'CROWN1',
    id: 'crown_player_01',
    clientKey: 'crown_player_key_01',
    x: 30,
    y: 0,
    z: 0
  });
  assert.equal(kept.data.self.score, 60, 'the next sync keeps the server score after leaving the pyramid');
  assert.equal(kept.data.self.crownDwell, null);
});


