import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  awardCrownDwellPoints,
  computeWorldRound,
  crownPyramidTierPoints,
  evaluateWorldRoundClaim,
  resolveWorldChallengeForRoom
} from '../cloudflare/noteschallenge-auth/worker.js';

const html = fs.readFileSync(new URL('../world-3d.html', import.meta.url), 'utf8');
const workerSrc = fs.readFileSync(new URL('../cloudflare/noteschallenge-auth/worker.js', import.meta.url), 'utf8');

const BASE_POINTS = {
  tiles: 150,
  piano: 165,
  gates: 170,
  turntable: 165,
  freeze: 160
};

function mulberry(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function playingRound(mode, seed, topic) {
  const now = 1_700_000_000_000;
  const ms = {
    mode: mode,
    topic: topic || 'notes',
    level: 'basic',
    seed: seed,
    seq: 1,
    phase: 'playing',
    epochMs: now - 2000
  };
  const round = computeWorldRound(ms, now);
  assert.equal(round.roomPhase, 'playing');
  assert.equal(round.phase, 'countdown');
  assert.ok(round.roundElapsedSec > 0);
  return { ms, round };
}

function fresh(extra) {
  return Object.assign({
    score: 0,
    streak: 0,
    awardedRounds: {},
    x: 0,
    y: 0,
    z: 0
  }, extra || {});
}

function expectedTier(x, y, z) {
  const dist = Math.hypot(x, z);
  if (dist > 7.6 || y > 2.6) return 0;
  if (dist <= 2.7 && y >= 1.8) return 40;
  return 20;
}

function streakMultiplier(streak, isFinale) {
  const streakMult = streak >= 5 ? 3 : (streak >= 3 ? 2 : 1);
  return streakMult * (isFinale ? 2 : 1);
}

test('answer text alone does not award piano, turntable, tiles, gates, or freeze points', () => {
  const claimFn = workerSrc.slice(
    workerSrc.indexOf('export function evaluateWorldRoundClaim'),
    workerSrc.indexOf('function clampCoord')
  );
  assert.equal(claimFn.includes('claim.answer'), false);
  assert.equal(claimFn.includes('ch.ans'), false);

  const modes = ['piano', 'turntable', 'tiles', 'gates', 'freeze'];
  const topics = ['notes', 'rhythm', 'ear', 'terms'];
  const rng = mulberry(20261209);
  for (let i = 0; i < 36; i++) {
    const mode = modes[i % modes.length];
    const topic = topics[Math.floor(rng() * topics.length)];
    const { ms, round } = playingRound(mode, 1000 + i * 17, topic);
    const ch = resolveWorldChallengeForRoom(ms, round);
    assert.ok(ch && ch.ans, `${mode} challenge`);

    const answerOnly = fresh();
    const cheated = evaluateWorldRoundClaim(ms, round, answerOnly, {
      roundKey: round.roundKey,
      answer: ch.ans,
      points: 999999,
      won: true
    });
    assert.equal(cheated.won, false, `${mode} answer-only won`);
    assert.equal(cheated.points, 0, `${mode} answer-only points`);
    assert.equal(answerOnly.score, 0, `${mode} answer-only score`);

    const wrongField = fresh();
    const wrongClaim = { roundKey: round.roundKey, answer: ch.ans, points: 50000, won: true };
    if (mode === 'piano') {
      wrongClaim.keyId = ch.targetKeyId === 'C4' ? 'D4' : 'C4';
      wrongClaim.answer = ch.targetKeyId;
    } else if (mode === 'turntable') {
      wrongClaim.sector = (ch.correctIndex + 1) % 4;
    } else {
      wrongClaim.optionIndex = (ch.correctIndex + 1) % Math.max(2, (ch.options || []).length);
    }
    const missed = evaluateWorldRoundClaim(ms, round, wrongField, wrongClaim);
    assert.equal(missed.won, false, `${mode} wrong position with the right answer`);
    assert.equal(wrongField.score, 0, `${mode} wrong position score`);

    const placed = fresh();
    const goodClaim = { roundKey: round.roundKey, answer: 'not-the-answer', points: 1, won: false };
    if (mode === 'piano') goodClaim.keyId = ch.targetKeyId;
    else if (mode === 'turntable') goodClaim.sector = ch.correctIndex;
    else goodClaim.optionIndex = ch.correctIndex;
    const scored = evaluateWorldRoundClaim(ms, round, placed, goodClaim);
    assert.equal(scored.won, true, `${mode} positional field`);
    assert.equal(scored.points, BASE_POINTS[mode], `${mode} base points`);
    assert.equal(placed.score, BASE_POINTS[mode], `${mode} stored score`);
  }
});

test('crown claims still need the pyramid or a good orb, not an answer string', () => {
  const { ms, round } = playingRound('crown', 77, 'notes');
  const ch = resolveWorldChallengeForRoom(ms, round);
  const goodIdx = ch.orbs.findIndex((orb) => orb.good);
  assert.ok(goodIdx >= 0);

  const byAnswer = fresh({ x: 0, y: 2, z: 0 });
  const named = evaluateWorldRoundClaim(ms, round, byAnswer, {
    roundKey: round.roundKey,
    answer: 'C4 (Do)',
    points: 220,
    won: true
  });
  assert.equal(named.won, false);
  assert.equal(byAnswer.score, 0);

  const onPyramid = fresh({ x: 0, y: 2, z: 0 });
  const reached = evaluateWorldRoundClaim(ms, round, onPyramid, {
    roundKey: round.roundKey,
    reachedCrown: true
  });
  assert.equal(reached.won, true);
  assert.equal(onPyramid.score, 220);

  const offPyramid = fresh({ x: 20, y: 2, z: 0 });
  const missed = evaluateWorldRoundClaim(ms, round, offPyramid, {
    roundKey: round.roundKey,
    reachedCrown: true,
    answer: 'C4 (Do)',
    points: 220,
    won: true
  });
  assert.equal(missed.won, false);
  assert.equal(offPyramid.score, 0);

  const orb = fresh({ x: 20, y: 0, z: 0 });
  const collected = evaluateWorldRoundClaim(ms, round, orb, {
    roundKey: round.roundKey,
    orbIndex: goodIdx,
    answer: 'nope',
    points: 999
  });
  assert.equal(collected.won, true);
  assert.equal(collected.points, 65);
});

test('crown seconds follow server position and time, and a later sample keeps them', () => {
  const boundaries = [
    [0, 2.05, 0, 40],
    [0, 2.6, 0, 40],
    [2.7, 1.8, 0, 40],
    [2.7, 1.79, 0, 20],
    [2.71, 2, 0, 20],
    [7.6, 0, 0, 20],
    [7.61, 0, 0, 0],
    [0, 2.61, 0, 0],
    [6, 0.7, 0, 20],
    [12, 1, 0, 0]
  ];
  for (const [x, y, z, tier] of boundaries) {
    assert.equal(crownPyramidTierPoints(x, y, z), tier, `tier ${x},${y},${z}`);
    assert.equal(expectedTier(x, y, z), tier);
  }

  const { round } = playingRound('crown', 5, 'notes');
  const rng = mulberry(5500);
  for (let i = 0; i < 48; i++) {
    const x = (rng() * 24) - 12;
    const z = (rng() * 24) - 12;
    const y = (rng() * 5) - 1;
    const tier = expectedTier(x, y, z);
    const streak = Math.floor(rng() * 8);
    const isFinale = rng() < 0.5;
    const sample = Object.assign({}, round, { isFinale: isFinale });
    const player = fresh({ x: x, y: y, z: z, streak: streak });
    const t0 = 1_700_000_100_000 + i * 1000;
    const first = awardCrownDwellPoints(player, sample, t0);
    assert.equal(first.points, 0, 'the first sample never pays');
    assert.equal(player.score, 0);
    const second = awardCrownDwellPoints(player, sample, t0 + 1000);
    const mult = streakMultiplier(streak, isFinale);
    assert.equal(second.points, tier * mult, `second ${x},${y},${z} streak ${streak}`);
    assert.equal(player.score, tier * mult);
    const early = awardCrownDwellPoints(player, sample, t0 + 1400);
    assert.equal(early.points, 0);
    assert.equal(player.score, tier * mult, 'score survives a sample that is not a full second');
    player.x = 30;
    const left = awardCrownDwellPoints(player, sample, t0 + 2400);
    assert.equal(left.points, 0);
    assert.equal(player.score, tier * mult, 'stepping off does not erase awarded points');
  }

  const paused = fresh({ x: 0, y: 2.05, z: 0 });
  const t = 1_800_000_000_000;
  awardCrownDwellPoints(paused, round, t);
  awardCrownDwellPoints(paused, round, t + 600);
  paused.x = 20;
  awardCrownDwellPoints(paused, round, t + 900);
  paused.x = 0;
  const resumed = awardCrownDwellPoints(paused, round, t + 1400);
  assert.equal(resumed.points, 40, 'a short step off the pyramid pauses the partial second');
  assert.equal(paused.score, 40);

  const gapped = fresh({ x: 6, y: 0.5, z: 0 });
  awardCrownDwellPoints(gapped, round, t);
  const burst = awardCrownDwellPoints(gapped, round, t + 10000);
  assert.equal(burst.points, 0, 'an unobserved gap does not mint seconds');
  assert.equal(gapped.score, 0);
  const afterGap = awardCrownDwellPoints(gapped, round, t + 11000);
  assert.equal(afterGap.points, 20);
  assert.equal(gapped.score, 20);

  const held = fresh({ x: 0, y: 2.05, z: 0 });
  const closed = Object.assign({}, round, { roundElapsedSec: 0 });
  awardCrownDwellPoints(held, closed, t);
  awardCrownDwellPoints(held, closed, t + 5000);
  assert.equal(held.score, 0, 'the loading clock does not pay');

  const reveal = Object.assign({}, round, { phase: 'reveal' });
  awardCrownDwellPoints(held, round, t);
  awardCrownDwellPoints(held, round, t + 800);
  awardCrownDwellPoints(held, reveal, t + 900);
  awardCrownDwellPoints(held, round, t + 1000);
  const afterReveal = awardCrownDwellPoints(held, round, t + 2000);
  assert.equal(afterReveal.points, 40);
  assert.equal(held.score, 40, 'reveal clears the partial second');

  const watching = fresh({ x: 0, y: 2.05, z: 0, spectateRoundKey: round.roundKey });
  awardCrownDwellPoints(watching, round, t);
  awardCrownDwellPoints(watching, round, t + 3000);
  assert.equal(watching.score, 0);

  const finale = fresh({ x: 0, y: 2.05, z: 0, streak: 5 });
  const finaleRound = Object.assign({}, round, { isFinale: true });
  awardCrownDwellPoints(finale, finaleRound, t);
  const peaked = awardCrownDwellPoints(finale, finaleRound, t + 1000);
  assert.equal(peaked.points, 240);
  assert.equal(finale.score, 240);
});

test('the crown pyramid tick no longer adds points on the client', () => {
  const start = html.indexOf('// 3-Tier Crown Pyramid Scoring');
  const orbs = html.indexOf('arenaOrbs.forEach', start);
  assert.ok(start > 0 && orbs > start);
  const head = html.slice(start, orbs);
  assert.equal(head.includes('addScore'), false);
  assert.equal(head.includes('crownTick'), false);
  assert.match(head, /reachedCrown:\s*true/);
  assert.match(html, /data\.self\.crownDwell/);
  assert.equal(html.includes('addScore(tierPts)'), false);
});
