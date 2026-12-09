/**
 * 糖豆人音樂派對世界 3D — 50人多地形關卡、動作與音樂教育核心模組 (MusicPartyWorldLogic)
 * - 六大立體關卡地形：
 *   1. tiles     🟦 懸浮蜂巢地磚陣
 *   2. piano     🎹 13鍵巨型立體鋼琴階梯（白鍵 0.55m ＋ 黑鍵 1.25m 雙層高低差）
 *   3. gates     🚪 峽谷加速帶＋擺錘音門衝關賽
 *   4. turntable 💿 雙環反向旋轉黑膠唱片轉盤
 *   5. freeze    🥁 四島彩虹橋浮空鼓陣
 *   6. crown     👑 三層黃金金字塔皇冠山丘（0.65m / 1.35m / 2.05m 登頂搶分）
 * - 綜藝五關皇冠秀 (mix)：5 關一輪全部採用不同立體地形！
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MusicPartyWorldLogic = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DEFAULT_STAGE_QUESTIONS = 10;

  var ARENA_METRICS = {
    maxPlayers: 50,
    islandRadius: 38.0,
    tileSize: 6.8,
    tileGap: 7.5,
    tilePitHalf: 11.1,
    gateCount: 4,
    gateXs: [-13.5, -4.5, 4.5, 13.5],
    gateZ: -6.5,
    gateWidth: 5.8,
    gateBumpers: [
      { x: -9.0, z: 4.2, radius: 1.35 },
      { x: 0.0, z: 3.5, radius: 1.45 },
      { x: 9.0, z: 4.2, radius: 1.35 }
    ],
    gateBoostPads: [
      { x: -11.0, z: 10.2, w: 3.2, d: 2.6 },
      { x: 0.0, z: 10.6, w: 3.4, d: 2.6 },
      { x: 11.0, z: 10.2, w: 3.2, d: 2.6 }
    ],
    turntableRadius: 19.2,
    turntableInnerRadius: 9.8,
    turntableOmega: 0.42,
    freezeZoneRadius: 5.2,
    freezeCoords: [
      { x: -13.5, z: -11.5, color: 0xf43f5e },
      { x: 13.5, z: -11.5, color: 0x0ea5e9 },
      { x: -13.5, z: 11.5, color: 0x10b981 },
      { x: 13.5, z: 11.5, color: 0xa855f7 }
    ],
    crownRadius: 7.6,
    crownTiers: [
      { radius: 7.6, height: 0.65 },
      { radius: 5.0, height: 1.35 },
      { radius: 2.7, height: 2.05 }
    ],
    crownOrbCount: 14
  };

  // 13 Giant 3D Grand Piano Keys (8 White C4..C5 + 5 Raised Black Sharps/Flats)
  var PIANO_STAGE_KEYS = [
    { id: 'C4',  label: 'C4 (Do)', isSharp: false, x: -13.3, z: 0.8,  w: 3.55, d: 13.6, topY: 0.55, freq: 261.63 },
    { id: 'D4',  label: 'D4 (Re)', isSharp: false, x: -9.5,  z: 0.8,  w: 3.55, d: 13.6, topY: 0.55, freq: 293.66 },
    { id: 'E4',  label: 'E4 (Mi)', isSharp: false, x: -5.7,  z: 0.8,  w: 3.55, d: 13.6, topY: 0.55, freq: 329.63 },
    { id: 'F4',  label: 'F4 (Fa)', isSharp: false, x: -1.9,  z: 0.8,  w: 3.55, d: 13.6, topY: 0.55, freq: 349.23 },
    { id: 'G4',  label: 'G4 (Sol)',isSharp: false, x: 1.9,   z: 0.8,  w: 3.55, d: 13.6, topY: 0.55, freq: 392.00 },
    { id: 'A4',  label: 'A4 (La)', isSharp: false, x: 5.7,   z: 0.8,  w: 3.55, d: 13.6, topY: 0.55, freq: 440.00 },
    { id: 'B4',  label: 'B4 (Si)', isSharp: false, x: 9.5,   z: 0.8,  w: 3.55, d: 13.6, topY: 0.55, freq: 493.88 },
    { id: 'C5',  label: 'C5 (高Do)',isSharp: false, x: 13.3,  z: 0.8,  w: 3.55, d: 13.6, topY: 0.55, freq: 523.25 },
    // Elevated Black Keys (topY: 1.25m, placed toward back half of white keys)
    { id: 'C#4', label: 'C♯4 / D♭4', isSharp: true, x: -11.4, z: -2.1, w: 2.25, d: 8.0, topY: 1.25, freq: 277.18 },
    { id: 'Eb4', label: 'E♭4 / D♯4', isSharp: true, x: -7.6,  z: -2.1, w: 2.25, d: 8.0, topY: 1.25, freq: 311.13 },
    { id: 'F#4', label: 'F♯4 / G♭4', isSharp: true, x: 0.0,   z: -2.1, w: 2.25, d: 8.0, topY: 1.25, freq: 369.99 },
    { id: 'G#4', label: 'G♯4 / A♭4', isSharp: true, x: 3.8,   z: -2.1, w: 2.25, d: 8.0, topY: 1.25, freq: 415.30 },
    { id: 'Bb4', label: 'B♭4 / A♯4', isSharp: true, x: 7.6,   z: -2.1, w: 2.25, d: 8.0, topY: 1.25, freq: 466.16 }
  ];

  // Every round in the 5-Round Crown Show uses a completely distinct 3D layout!
  var MIX_ROTATION = ['tiles', 'piano', 'gates', 'turntable', 'crown'];

  function hashSeed(str) {
    var s = String(str || 'MUSIC1');
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function createSeededRng(seed) {
    var a = (Number(seed) >>> 0) || 1;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffleWithRng(list, rng) {
    var arr = list.slice();
    var rand = rng || Math.random;
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function shortestAngleDiff(fromRad, toRad) {
    var twoPi = Math.PI * 2;
    var diff = (toRad - fromRad) % twoPi;
    if (diff > Math.PI) diff -= twoPi;
    if (diff < -Math.PI) diff += twoPi;
    return diff;
  }

  var NOTE_FREQ_MAP = {
    'C3': 130.81, 'D3': 146.83, 'E3': 164.81, 'F3': 174.61, 'G3': 196.00, 'A3': 220.00, 'B3': 246.94,
    'C4': 261.63, 'C♯4': 277.18, 'D4': 293.66, 'E♭4': 311.13, 'E4': 329.63, 'F4': 349.23,
    'F♯4': 369.99, 'G4': 392.00, 'G♯4': 415.30, 'A4': 440.00, 'B♭4': 466.16, 'B4': 493.88,
    'C5': 523.25, 'D5': 587.33, 'E5': 659.25, 'F5': 698.46, 'G5': 783.99
  };
  var PENTA_FALLBACK = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25, 783.99];

  function labelToFreq(label, fallbackIndex) {
    var s = String(label || '');
    var keys = Object.keys(NOTE_FREQ_MAP);
    for (var i = 0; i < keys.length; i++) {
      if (s.indexOf(keys[i]) === 0 || s.indexOf(keys[i] + ' ') === 0) return NOTE_FREQ_MAP[keys[i]];
    }
    if (s.indexOf('Do') >= 0) return 523.25;
    if (s.indexOf('Re') >= 0) return 587.33;
    if (s.indexOf('Mi') >= 0) return 659.25;
    if (s.indexOf('Fa') >= 0) return 349.23;
    if (s.indexOf('Sol') >= 0) return 392.00;
    if (s.indexOf('La') >= 0) return 440.00;
    if (s.indexOf('Si') >= 0) return 493.88;
    var idx = Math.abs(Number(fallbackIndex) || hashSeed(s)) % PENTA_FALLBACK.length;
    return PENTA_FALLBACK[idx];
  }

  function computeSpawnSlot(slotIndex, effectiveMode) {
    var idx = ((Math.floor(Number(slotIndex) || 0) % 50) + 50) % 50;
    if (effectiveMode === 'gates' || effectiveMode === 'piano') {
      var row = Math.floor(idx / 17);
      var col = idx % 17;
      var colsInRow = row === 2 ? 16 : 17;
      var x = (col - (colsInRow - 1) * 0.5) * 1.95;
      var baseZ = effectiveMode === 'piano' ? 12.2 : 16.5;
      var z = baseZ + row * 2.25;
      return { x: Number(x.toFixed(2)), z: Number(z.toFixed(2)), yaw: Math.PI };
    }
    var ring = idx < 25 ? 0 : 1;
    var posInRing = idx < 25 ? idx : (idx - 25);
    var rad = ring === 0 ? 16.8 : 20.6;
    var ang = (posInRing / 25) * Math.PI * 2 + ring * 0.12;
    var sx = Math.cos(ang) * rad;
    var sz = Math.sin(ang) * rad;
    return {
      x: Number(sx.toFixed(2)),
      z: Number(sz.toFixed(2)),
      yaw: Number(Math.atan2(-sx, -sz).toFixed(2))
    };
  }

  /**
   * Computes turntable sector index (0..3) and tangential velocity at (px, pz)
   * given deterministic turntable rotation angle `turntableAngle` (matching Three.js group.rotation.y).
   */
  function computeTurntableState(px, pz, turntableAngle) {
    var r = Math.hypot(px, pz);
    if (r > ARENA_METRICS.turntableRadius || r < 0.01) {
      return { onTurntable: false, sector: -1, carryVx: 0, carryVz: 0 };
    }
    // World angle in XZ plane -> local angle inside Three.js group rotated by `rotation.y = turntableAngle`
    // Local point (lx, lz) rotated by +Y `a` goes to: wx = lx*cos(a) + lz*sin(a), wz = -lx*sin(a) + lz*cos(a)
    // Inverse: lx = wx*cos(a) - wz*sin(a), lz = wx*sin(a) + wz*cos(a)
    var cosA = Math.cos(turntableAngle);
    var sinA = Math.sin(turntableAngle);
    var lx = px * cosA - pz * sinA;
    var lz = px * sinA + pz * cosA;
    var localAng = Math.atan2(lz, lx); // [-pi, pi]
    if (localAng < 0) localAng += Math.PI * 2;
    var sector = Math.floor(localAng / (Math.PI * 0.5)) % 4;

    // Tangential carry velocity from rotation.y += omega * dt:
    // d(wx)/dt = omega * wz, d(wz)/dt = -omega * wx
    var omega = r < ARENA_METRICS.turntableInnerRadius
      ? ARENA_METRICS.turntableOmega
      : ARENA_METRICS.turntableOmega * 0.75;
    return {
      onTurntable: true,
      sector: sector,
      carryVx: omega * pz,
      carryVz: -omega * px
    };
  }

  var SURNAMES = ['陳', '李', '張', '黃', '林', '吳', '周', '鄭', '何', '劉', '梁', '謝', '蘇', '郭', '馬', '葉', '鄧'];
  var GIVEN_NAMES = ['樂彤', '子軒', '思穎', '浩然', '嘉欣', '柏霖', '芷晴', '宇軒', '詠琳', '俊傑', '心怡', '卓霖', '曉晴', '梓軒', '雅婷', '宥辰', '語嫣'];
  var CLASSES = ['A', 'B', 'C', 'D', 'E'];
  var BOT_SKINS = [0xf472b6, 0x38bdf8, 0xa855f7, 0x10b981, 0xf59e0b, 0x22d3ee, 0xf43f5e, 0x818cf8, 0xfacc15, 0x34d399];
  var BOT_HATS = ['headphones', 'crown', 'conductor', 'star', 'none'];

  var CLASSROOM_CROWD_DEFAULT = 0;
  var VALID_CROWD_TARGETS = [0, 12, 30, 50];

  function normalizeCrowdTarget(raw) {
    var n = Math.floor(Number(raw));
    return VALID_CROWD_TARGETS.indexOf(n) >= 0 ? n : CLASSROOM_CROWD_DEFAULT;
  }

  function botDisplayName(name) {
    var s = String(name == null ? '' : name).trim();
    if (!s) s = '機械人';
    return s.indexOf('🤖') === 0 ? s : ('🤖 ' + s);
  }

  function generateBotRoster(count) {
    var n = Math.max(0, Math.min(49, Math.floor(Number(count) || 0)));
    var list = [];
    for (var i = 0; i < n; i++) {
      var sur = SURNAMES[i % SURNAMES.length];
      var giv = GIVEN_NAMES[(i * 3 + Math.floor(i / SURNAMES.length)) % GIVEN_NAMES.length];
      var cls = CLASSES[i % CLASSES.length];
      list.push({
        index: i + 1,
        name: botDisplayName(sur + giv + '·' + cls),
        skin: BOT_SKINS[i % BOT_SKINS.length],
        hat: BOT_HATS[i % BOT_HATS.length],
        isBot: true
      });
    }
    return list;
  }

  /**
   * Class standings count humans only. Bots never take a rank.
   * The visible window is at most `limit` (≤50). If the local player
   * sits past that window, they are appended and pinnedSelf is true.
   */
  function buildPartyStandings(entries, opts) {
    var limitRaw = opts && opts.limit != null ? Number(opts.limit) : 50;
    var limit = Math.max(1, Math.min(50, Math.floor(limitRaw) || 50));
    var humans = [];
    var list = Array.isArray(entries) ? entries : [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!e || e.isBot) continue;
      humans.push({
        id: e.id || '',
        name: String(e.name || '玩家'),
        score: Number(e.score) || 0,
        isMe: !!e.isMe,
        isHost: !!e.isHost,
        spectating: !!e.spectating,
        isRemote: !!e.isRemote,
        isBot: false
      });
    }
    humans.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return String(a.name).localeCompare(String(b.name));
    });
    var myIndex = -1;
    for (var j = 0; j < humans.length; j++) {
      humans[j].rank = j + 1;
      if (humans[j].isMe && myIndex < 0) myIndex = j;
    }
    var shown = humans.slice(0, limit);
    var pinnedSelf = false;
    if (myIndex >= limit) {
      shown.push(humans[myIndex]);
      pinnedSelf = true;
    }
    return {
      entries: shown,
      total: humans.length,
      myRank: myIndex >= 0 ? myIndex + 1 : 0,
      myScore: myIndex >= 0 ? humans[myIndex].score : 0,
      pinnedSelf: pinnedSelf
    };
  }

  var MODE_CONFIG = {
    mix: {
      id: 'mix',
      name: '🎡 綜藝五關皇冠秀',
      short: '綜藝皇冠秀',
      roundSec: 10.0,
      revealSec: 3.0,
      sub: '五關五種地形輪播：蜂巢地磚 → 巨型琴鍵 → 峽谷音門 → 黑膠轉盤 → 皇冠金字塔！'
    },
    tiles: {
      id: 'tiles',
      name: '🟦 蜂巢地磚生存戰',
      short: '蜂巢地磚',
      roundSec: 8.5,
      revealSec: 2.8,
      sub: '看準高空懸浮答案牌衝上正確地磚（可容納 50 人），錯題地磚將墜入雲海！'
    },
    piano: {
      id: 'piano',
      name: '🎹 巨型琴鍵階梯賽',
      short: '巨型琴鍵',
      roundSec: 9.0,
      revealSec: 2.8,
      sub: '跳上 13 鍵巨型立體鋼琴（白鍵一階／黑鍵高階）踩住正確音鍵，錯鍵下沉！'
    },
    gates: {
      id: 'gates',
      name: '🚪 峽谷音門大衝關',
      short: '峽谷音門',
      roundSec: 10.0,
      revealSec: 2.6,
      sub: '踩加速帶、閃避擺錘與定音鼓，飛撲撞破正確答案的音樂拱門衝上終點台！'
    },
    turntable: {
      id: 'turntable',
      name: '💿 黑膠轉盤離心戰',
      short: '黑膠轉盤',
      roundSec: 9.0,
      revealSec: 2.8,
      sub: '地面會隨黑膠唱片旋轉！逆著離心力與障礙棒，留在正確顏色的音樂扇區！'
    },
    freeze: {
      id: 'freeze',
      name: '🥁 四島浮空搶位戰',
      short: '四島搶位',
      roundSec: 8.5,
      revealSec: 2.8,
      sub: '跨越彩虹連接橋與四支旋轉棒，在倒數歸零前登上正確的浮空音樂鼓島！'
    },
    crown: {
      id: 'crown',
      name: '👑 金字塔皇冠山丘',
      short: '皇冠山丘',
      roundSec: 16.0,
      revealSec: 3.0,
      sub: '拾級跳上三層黃金金字塔頂端每秒高分加冕，或收集雙環漂浮音符球！'
    },
    free: {
      id: 'free',
      name: '🎪 自由派對樂園',
      short: '自由樂園',
      roundSec: 0,
      revealSec: 0,
      sub: '自由探索：十鍵彩虹鋼琴橋、六大彈跳鼓墊、3D 舞步與三大傳送門！'
    }
  };

  var TOPIC_META = {
    mixed: { id: 'mixed', label: '🎵 綜合音樂', badge: '綜合音樂挑戰' },
    notes: { id: 'notes', label: '🎼 視譜認音', badge: '五線譜視譜' },
    rhythm: { id: 'rhythm', label: '🥁 節奏拍號', badge: '節奏與拍號' },
    ear: { id: 'ear', label: '🎹 音程聽力', badge: '聽力辨音挑戰' },
    terms: { id: 'terms', label: '🎭 術語表情', badge: '力度速度術語' }
  };

  var LEVEL_META = {
    basic: { id: 'basic', label: '🌱 初階課堂' },
    advanced: { id: 'advanced', label: '🔥 進階挑戰' }
  };

  var PIANO_QUESTIONS = [
    { level: 'basic', title: '請跳上「中央 C（下加一線 Do）」白鍵！', keyId: 'C4', clef: 'treble', staffStep: -2, acc: '', audio: [261.63] },
    { level: 'basic', title: '請跳上高音譜號「第一線 E4 (Mi)」白鍵！', keyId: 'E4', clef: 'treble', staffStep: 0, acc: '', audio: [329.63] },
    { level: 'basic', title: '請跳上高音譜號「第一間 F4 (Fa)」白鍵！', keyId: 'F4', clef: 'treble', staffStep: 1, acc: '', audio: [349.23] },
    { level: 'basic', title: '請跳上高音譜號「第二線 G4 (Sol)」白鍵！', keyId: 'G4', clef: 'treble', staffStep: 2, acc: '', audio: [392.00] },
    { level: 'basic', title: '請跳上高音譜號「第二間 A4 (La)」白鍵！', keyId: 'A4', clef: 'treble', staffStep: 3, acc: '', audio: [440.00] },
    { level: 'basic', title: '請跳上高音譜號「第三線 B4 (Si)」白鍵！', keyId: 'B4', clef: 'treble', staffStep: 4, acc: '', audio: [493.88] },
    { level: 'basic', title: '請跳上高音譜號「第三間 C5 (高音Do)」白鍵！', keyId: 'C5', clef: 'treble', staffStep: 5, acc: '', audio: [523.25] },
    { level: 'basic', title: '從 C4 往上數「純五度」是哪一個琴鍵？', keyId: 'G4', seq: [261.63, 392.00] },
    { level: 'advanced', title: 'G 大調的調號包含哪一個「高層黑鍵」？', keyId: 'F#4', clef: 'treble', staffStep: 1, acc: '#', audio: [369.99] },
    { level: 'advanced', title: 'F 大調的調號包含哪一個「高層黑鍵」？', keyId: 'Bb4', clef: 'treble', staffStep: 4, acc: 'b', audio: [466.16] },
    { level: 'advanced', title: 'C 小調三和弦的中間音（C 往上小三度）是哪個黑鍵？', keyId: 'Eb4', seq: [261.63, 311.13] },
    { level: 'advanced', title: 'A 大調三和弦的中間音（A 往上大三度）對應哪個黑鍵音名？', keyId: 'C#4', audio: [277.18] },
    { level: 'advanced', title: '低音譜號「上加一線」對應巨型鋼琴最左邊哪個鍵？', keyId: 'C4', clef: 'bass', staffStep: 10, acc: '', audio: [261.63] }
  ];

  var QUESTION_BANK = {
    notes: [
      { level: 'basic', title: '高音譜號「下加一線」是什麼音？', ans: 'C4 (Do)', pool: ['C4 (Do)', 'D4 (Re)', 'E4 (Mi)', 'F4 (Fa)', 'G4 (Sol)', 'A4 (La)', 'B4 (Si)', 'C5', 'D5'], clef: 'treble', staffStep: -2, acc: '', audio: [261.63] },
      { level: 'basic', title: '高音譜號「下加一間」是什麼音？', ans: 'D4 (Re)', pool: ['C4 (Do)', 'D4 (Re)', 'E4 (Mi)', 'F4 (Fa)', 'G4 (Sol)', 'A4 (La)', 'B4 (Si)', 'C5', 'E5'], clef: 'treble', staffStep: -1, acc: '', audio: [293.66] },
      { level: 'basic', title: '高音譜號「第一線」是什麼音？', ans: 'E4 (Mi)', pool: ['C4 (Do)', 'D4 (Re)', 'E4 (Mi)', 'F4 (Fa)', 'G4 (Sol)', 'A4 (La)', 'B4 (Si)', 'C5', 'F5'], clef: 'treble', staffStep: 0, acc: '', audio: [329.63] },
      { level: 'basic', title: '高音譜號「第一間」是什麼音？', ans: 'F4 (Fa)', pool: ['C4 (Do)', 'D4 (Re)', 'E4 (Mi)', 'F4 (Fa)', 'G4 (Sol)', 'A4 (La)', 'B4 (Si)', 'C5', 'D5'], clef: 'treble', staffStep: 1, acc: '', audio: [349.23] },
      { level: 'basic', title: '高音譜號「第二線（G 線）」是什麼音？', ans: 'G4 (Sol)', pool: ['C4 (Do)', 'D4 (Re)', 'E4 (Mi)', 'F4 (Fa)', 'G4 (Sol)', 'A4 (La)', 'B4 (Si)', 'C5', 'E5'], clef: 'treble', staffStep: 2, acc: '', audio: [392.00] },
      { level: 'basic', title: '高音譜號「第二間」是什麼音？', ans: 'A4 (La)', pool: ['C4 (Do)', 'D4 (Re)', 'E4 (Mi)', 'F4 (Fa)', 'G4 (Sol)', 'A4 (La)', 'B4 (Si)', 'C5', 'F5'], clef: 'treble', staffStep: 3, acc: '', audio: [440.00] },
      { level: 'basic', title: '高音譜號「第三線」是什麼音？', ans: 'B4 (Si)', pool: ['C4 (Do)', 'D4 (Re)', 'E4 (Mi)', 'F4 (Fa)', 'G4 (Sol)', 'A4 (La)', 'B4 (Si)', 'C5', 'D5'], clef: 'treble', staffStep: 4, acc: '', audio: [493.88] },
      { level: 'basic', title: '高音譜號「第三間」是什麼音？', ans: 'C5 (Do)', pool: ['C4 (Do)', 'D4 (Re)', 'E4 (Mi)', 'F4 (Fa)', 'G4 (Sol)', 'A4 (La)', 'B4 (Si)', 'C5 (Do)', 'E5'], clef: 'treble', staffStep: 5, acc: '', audio: [523.25] },
      { level: 'basic', title: '高音譜號「第四間」是什麼音？', ans: 'E5 (Mi)', pool: ['E5 (Mi)', 'D5 (Re)', 'C5 (Do)', 'F5 (Fa)', 'G4 (Sol)', 'A4 (La)', 'B4 (Si)', 'F4', 'D4'], clef: 'treble', staffStep: 7, acc: '', audio: [659.25] },
      { level: 'advanced', title: '低音譜號「第二間」是什麼音？', ans: 'C3 (Do)', pool: ['C3 (Do)', 'A2 (La)', 'B2 (Si)', 'D3 (Re)', 'E3 (Mi)', 'F3 (Fa)', 'G3 (Sol)', 'G2', 'A3'], clef: 'bass', staffStep: 3, acc: '', audio: [130.81] },
      { level: 'advanced', title: '低音譜號「第四線（F 線）」是什麼音？', ans: 'F3 (Fa)', pool: ['F3 (Fa)', 'D3 (Re)', 'E3 (Mi)', 'G3 (Sol)', 'A3 (La)', 'C3 (Do)', 'B2 (Si)', 'G2', 'C4'], clef: 'bass', staffStep: 6, acc: '', audio: [174.61] },
      { level: 'advanced', title: '低音譜號「上加一線」是什麼音？', ans: 'C4 (中央C)', pool: ['C4 (中央C)', 'A3 (La)', 'B3 (Si)', 'G3 (Sol)', 'F3 (Fa)', 'D4 (Re)', 'E3 (Mi)', 'D3', 'G2'], clef: 'bass', staffStep: 10, acc: '', audio: [261.63] },
      { level: 'advanced', title: '譜上的升記號音符是什麼音？', ans: 'F♯4', pool: ['F♯4', 'F♭4', 'G♯4', 'E♯4', 'C♯5', 'B♭4', 'D♯4', 'A♯4', 'G4'], clef: 'treble', staffStep: 1, acc: '#', audio: [369.99] },
      { level: 'advanced', title: '譜上的降記號音符是什麼音？', ans: 'B♭4', pool: ['B♭4', 'B♯4', 'E♭4', 'A♭4', 'D♭5', 'F♯4', 'G♭4', 'C5', 'A4'], clef: 'treble', staffStep: 4, acc: 'b', audio: [466.16] },
      { level: 'advanced', title: 'G 大調的調號包含哪一個升降音？', ans: 'F♯', pool: ['F♯', 'B♭', 'C♯', 'E♭', 'G♯', 'A♭', 'D♯', '無升降', 'F♭'] },
      { level: 'advanced', title: 'F 大調的調號包含哪一個升降音？', ans: 'B♭', pool: ['B♭', 'F♯', 'E♭', 'C♯', 'A♭', 'G♯', 'D♭', '無升降', 'B♯'] }
    ],
    rhythm: [
      { level: 'basic', title: '四分音符（♩）在 4/4 拍中佔幾拍？', ans: '1 拍', pool: ['1 拍', '2 拍', '4 拍', '0.5 拍', '3 拍', '1.5 拍', '0.25 拍', '6 拍', '8 拍'] },
      { level: 'basic', title: '二分音符（𝅗𝅥）在 4/4 拍中佔幾拍？', ans: '2 拍', pool: ['2 拍', '1 拍', '4 拍', '0.5 拍', '3 拍', '1.5 拍', '0.25 拍', '6 拍', '8 拍'] },
      { level: 'basic', title: '全音符（𝅝）在 4/4 拍中佔幾拍？', ans: '4 拍', pool: ['4 拍', '2 拍', '1 拍', '0.5 拍', '3 拍', '1.5 拍', '6 拍', '8 拍', '0.25 拍'] },
      { level: 'basic', title: '附點二分音符（𝅗𝅥.）在 4/4 拍中佔幾拍？', ans: '3 拍', pool: ['3 拍', '2 拍', '4 拍', '1.5 拍', '1 拍', '0.5 拍', '2.5 拍', '6 拍', '0.75 拍'] },
      { level: 'basic', title: '八分音符（♪）在 4/4 拍中佔幾拍？', ans: '0.5 拍', pool: ['0.5 拍', '1 拍', '2 拍', '0.25 拍', '1.5 拍', '3 拍', '4 拍', '0.75 拍', '6 拍'] },
      { level: 'basic', title: '圓舞曲（Waltz）最典型的拍號是？', ans: '3/4 拍', pool: ['3/4 拍', '2/4 拍', '4/4 拍', '6/8 拍', '2/2 拍', '5/4 拍', '7/8 拍', '12/8 拍', '9/8 拍'] },
      { level: 'basic', title: '進行曲（March）常見的二拍子拍號是？', ans: '2/4 拍', pool: ['2/4 拍', '3/4 拍', '6/8 拍', '9/8 拍', '5/4 拍', '7/8 拍', '3/8 拍', '12/8 拍', '3/2 拍'] },
      { level: 'advanced', title: '十六分音符（𝅘𝅥𝅯）在 4/4 拍中佔幾拍？', ans: '0.25 拍', pool: ['0.25 拍', '0.5 拍', '1 拍', '0.75 拍', '1.5 拍', '2 拍', '0.125 拍', '3 拍', '4 拍'] },
      { level: 'advanced', title: '附點四分音符（♩.）在 4/4 拍中佔幾拍？', ans: '1.5 拍', pool: ['1.5 拍', '1 拍', '2 拍', '2.5 拍', '3 拍', '0.75 拍', '0.5 拍', '4 拍', '1.25 拍'] },
      { level: 'advanced', title: '6/8 拍屬於哪一類拍子？', ans: '複二拍子', pool: ['複二拍子', '單三拍子', '單二拍子', '複三拍子', '單四拍子', '混合拍子', '自由拍', '複四拍子', '切分拍'] },
      { level: 'advanced', title: '三個八分音符組成的「三連音」總共等於幾拍（4/4）？', ans: '1 拍', pool: ['1 拍', '1.5 拍', '2 拍', '3 拍', '0.5 拍', '0.75 拍', '4 拍', '2.5 拍', '6 拍'] }
    ],
    ear: [
      { level: 'basic', title: '聆聽和弦：這組明亮開朗的和弦是？', ans: '大三和弦 Major', pool: ['大三和弦 Major', '小三和弦 Minor', '減三和弦 Dim', '增三和弦 Aug', '純五度 P5', '純八度 P8', '大二度 M2', '小二度 m2', '純四度 P4'], chord: [261.63, 329.63, 392.00] },
      { level: 'basic', title: '聆聽和弦：這組柔和憂鬱的和弦是？', ans: '小三和弦 Minor', pool: ['小三和弦 Minor', '大三和弦 Major', '減三和弦 Dim', '增三和弦 Aug', '純五度 P5', '純八度 P8', '大二度 M2', '小二度 m2', '純四度 P4'], chord: [261.63, 311.13, 392.00] },
      { level: 'basic', title: '聆聽音程：兩個音相差一個八度是？', ans: '純八度 P8', pool: ['純八度 P8', '純五度 P5', '大三度 M3', '小三度 m3', '純四度 P4', '大二度 M2', '大六度 M6', '大七度 M7', '同度 P1'], seq: [261.63, 523.25] },
      { level: 'basic', title: '聆聽音程：號角般寬廣協和的 C → G 是？', ans: '純五度 P5', pool: ['純五度 P5', '純八度 P8', '大三度 M3', '小三度 m3', '純四度 P4', '大二度 M2', '大六度 M6', '小二度 m2', '大七度 M7'], seq: [261.63, 392.00] },
      { level: 'basic', title: '聆聽音程：明亮溫暖的 Do → Mi 是？', ans: '大三度 M3', pool: ['大三度 M3', '小三度 m3', '純五度 P5', '純四度 P4', '純八度 P8', '大二度 M2', '小二度 m2', '大六度 M6', '小七度 m7'], seq: [261.63, 329.63] },
      { level: 'basic', title: '聆聽音程：相鄰的 Do → Re 是？', ans: '大二度 M2', pool: ['大二度 M2', '小二度 m2', '大三度 M3', '純四度 P4', '純五度 P5', '純八度 P8', '小三度 m3', '大六度 M6', '同度 P1'], seq: [261.63, 293.66] },
      { level: 'basic', title: '聆聽音程：明亮的 Do → La 是？', ans: '大六度 M6', pool: ['大六度 M6', '小六度 m6', '純五度 P5', '大三度 M3', '純四度 P4', '純八度 P8', '大七度 M7', '小三度 m3', '大二度 M2'], seq: [261.63, 440.00] },
      { level: 'advanced', title: '聆聽音程：柔和略帶憂傷的 C → E♭ 是？', ans: '小三度 m3', pool: ['小三度 m3', '大三度 M3', '純四度 P4', '純五度 P5', '大二度 M2', '小二度 m2', '純八度 P8', '大六度 M6', '增四度 A4'], seq: [261.63, 311.13] },
      { level: 'advanced', title: '聆聽和弦：緊張收縮的 C - E♭ - G♭ 是？', ans: '減三和弦 Dim', pool: ['減三和弦 Dim', '增三和弦 Aug', '大三和弦 Major', '小三和弦 Minor', '屬七和弦 Dom7', '大七和弦 Maj7', '純五度 P5', '純四度 P4', '掛留和弦'], chord: [261.63, 311.13, 369.99] },
      { level: 'advanced', title: '聆聽和弦：充滿解決傾向的四音和弦是？', ans: '屬七和弦 Dom7', pool: ['屬七和弦 Dom7', '大三和弦 Major', '小三和弦 Minor', '減三和弦 Dim', '增三和弦 Aug', '純八度 P8', '純五度 P5', '小二度 m2', '空五度和弦'], chord: [261.63, 329.63, 392.00, 466.16] },
      { level: 'advanced', title: '聆聽音程：結婚進行曲開頭 C → F 是？', ans: '純四度 P4', pool: ['純四度 P4', '純五度 P5', '大三度 M3', '小三度 m3', '大六度 M6', '純八度 P8', '小二度 m2', '大二度 M2', '大七度 M7'], seq: [261.63, 349.23] }
    ],
    terms: [
      { level: 'basic', title: '哪個力度記號代表「強（Loud）」？', ans: 'f (Forte)', pool: ['f (Forte)', 'p (Piano)', 'pp', 'mp', 'mf', 'ff', 'cresc.', 'dim.', 'rit.'] },
      { level: 'basic', title: '哪個力度記號代表「弱（Soft）」？', ans: 'p (Piano)', pool: ['p (Piano)', 'f (Forte)', 'ff', 'mf', 'mp', 'pp', 'cresc.', 'accel.', 'sfz'] },
      { level: 'basic', title: '哪個力度記號代表「極弱（Very Soft）」？', ans: 'pp', pool: ['pp', 'p', 'mp', 'mf', 'f', 'ff', 'sfz', 'cresc.', 'fp'] },
      { level: 'basic', title: '哪個速度術語代表「快板（Fast & Bright）」？', ans: 'Allegro', pool: ['Allegro', 'Adagio', 'Andante', 'Moderato', 'Largo', 'Ritardando', 'Legato', 'Staccato', 'Fermata'] },
      { level: 'basic', title: '哪個速度術語代表「行板（Walking Pace）」？', ans: 'Andante', pool: ['Andante', 'Allegro', 'Presto', 'Largo', 'Vivace', 'Ritardando', 'Accelerando', 'Forte', 'Piano'] },
      { level: 'basic', title: '代表「漸強（Gradually Louder）」的縮寫是？', ans: 'cresc.', pool: ['cresc.', 'dim.', 'rit.', 'accel.', 'stacc.', 'legato', 'pp', 'ff', 'D.C.'] },
      { level: 'basic', title: '將音高升高半音的「升記號」是？', ans: '♯', pool: ['♯', '♭', '♮', '𝄐', '𝄋', '𝄞', '𝄢', '𝄀', '𝄂'] },
      { level: 'advanced', title: '代表「漸慢（Gradually Slower）」的縮寫是？', ans: 'rit.', pool: ['rit.', 'accel.', 'cresc.', 'dim.', 'a tempo', 'vivace', 'presto', 'sfz', 'legato'] },
      { level: 'advanced', title: '代表「極快板（Very Fast）」的速度術語是？', ans: 'Presto', pool: ['Presto', 'Andante', 'Adagio', 'Moderato', 'Largo', 'Grave', 'Lento', 'Sostenuto', 'Cantabile'] },
      { level: 'advanced', title: '音符上方加小圓點代表什麼奏法？', ans: 'Staccato 斷奏', pool: ['Staccato 斷奏', 'Legato 連奏', 'Tenuto 保持音', 'Accent 重音', 'Fermata 延長', 'Tremolo 震音', 'Glissando 滑音', 'Pizzicato 撥奏', 'Arco 拉奏'] },
      { level: 'advanced', title: '取消先前升降記號的「還原記號」是？', ans: '♮', pool: ['♮', '♯', '♭', '𝄐', '𝄪', '𝄫', '𝄞', '𝄢', '𝄋'] }
    ]
  };

  var CROWN_CHALLENGES = [
    { level: 'basic', title: '收集「C 大調三和弦」組成音（C、E、G）！', targets: ['C4 (Do)', 'E4 (Mi)', 'G4 (Sol)', 'C5', 'E5', 'G5', 'Do'], decoys: ['F♯4', 'B♭4', 'D♭', 'A♭', 'C♯', 'G♯', 'F4'] },
    { level: 'basic', title: '收集「強音力度家族」（mf、f、ff、sfz）！', targets: ['mf', 'f', 'ff', 'sfz', 'f (強)', 'ff (極強)', 'cresc.'], decoys: ['pp', 'p', 'mp', 'dim.', 'rit.', 'p (弱)', 'pp (極弱)'] },
    { level: 'basic', title: '收集「1 拍以上音符」（♩、𝅗𝅥、𝅝、𝅗𝅥.）！', targets: ['♩ (1拍)', '𝅗𝅥 (2拍)', '𝅝 (4拍)', '𝅗𝅥. (3拍)', '♩', '𝅗𝅥', '𝅝'], decoys: ['♪ (0.5拍)', '𝅘𝅥𝅯 (0.25拍)', '𝄾 (休止)', '♭', '♯', '♪', '𝅘𝅥𝅯'] },
    { level: 'basic', title: '收集「G 大調三和弦」組成音（G、B、D）！', targets: ['G4 (Sol)', 'B4 (Si)', 'D4 (Re)', 'G5', 'B3', 'D5', 'Sol'], decoys: ['F♮', 'C♯', 'E♭', 'A♭', 'C4', 'F4', 'B♭4'] },
    { level: 'advanced', title: '收集「A 小調三和弦」組成音（A、C、E）！', targets: ['A4 (La)', 'C4 (Do)', 'E4 (Mi)', 'A3', 'C5', 'E5', 'La'], decoys: ['C♯', 'G♯', 'F♯4', 'B♭4', 'D♯', 'F4', 'B4'] },
    { level: 'advanced', title: '收集「G7 屬七和弦」組成音（G、B、D、F）！', targets: ['G4', 'B4', 'D5', 'F5', 'G3', 'B3', 'F4'], decoys: ['F♯4', 'C♯', 'E♭', 'A♭', 'C5', 'E4', 'B♭4'] },
    { level: 'advanced', title: '收集「快速速度術語」（Allegro、Vivace、Presto）！', targets: ['Allegro', 'Vivace', 'Presto', 'Allegretto', '快板', '急板', '活潑地'], decoys: ['Largo', 'Adagio', 'Grave', 'Lento', '廣板', '慢板', '行板'] },
    { level: 'advanced', title: '收集「中國五聲音階」（宮商角徵羽 Do Re Mi Sol La）！', targets: ['Do (宮)', 'Re (商)', 'Mi (角)', 'Sol (徵)', 'La (羽)', '宮', '徵'], decoys: ['Fa (清角)', 'Si (變宮)', 'F♯4', 'B♭4', 'E♭', 'A♭', 'C♯'] }
  ];

  var SCORED_MODES = ['tiles', 'piano', 'gates', 'turntable', 'freeze', 'crown'];
  var VALID_CLEFS = ['treble', 'bass', 'alto', 'tenor'];
  var VALID_ACCS = ['', '#', 'b', 'n', '##', 'bb'];
  var VALID_DURATIONS = ['w', 'h', 'q', '8'];
  var VALID_KEY_SIGS = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb'];

  var DEFAULT_SETTINGS = {
    roundSec: 0,
    revealSec: 0,
    escalate: false,
    shuffleQuestions: false,
    shuffleOptions: true,
    showLeaderboard: true,
    autoAdvance: true,
    crowdTarget: 0
  };

  var ESCALATION_TIERS = [
    { tier: 1, label: 'Lv.1 熱身',   speedMult: 1.00, timerFactor: 1.00, bpm: 120, poolMode: 'basic' },
    { tier: 2, label: 'Lv.2 加速',   speedMult: 1.20, timerFactor: 0.90, bpm: 128, poolMode: 'mixed' },
    { tier: 3, label: 'Lv.3 進階',   speedMult: 1.40, timerFactor: 0.80, bpm: 136, poolMode: 'mixed' },
    { tier: 4, label: 'Lv.4 極速',   speedMult: 1.62, timerFactor: 0.72, bpm: 146, poolMode: 'advanced' },
    { tier: 5, label: 'Lv.5 巔峰🔥', speedMult: 1.85, timerFactor: 0.65, bpm: 156, poolMode: 'advanced' }
  ];

  function computeEscalation(roundNum) {
    var r = Math.max(0, Math.floor(Number(roundNum) || 0));
    var idx = Math.min(ESCALATION_TIERS.length - 1, r);
    return ESCALATION_TIERS[idx];
  }

  function sanitizeQuizText(raw, maxLen) {
    var s = String(raw == null ? '' : raw);
    s = s.replace(/<script[\s\S]*?<\/script>/gi, '');
    s = s.replace(/<style[\s\S]*?<\/style>/gi, '');
    s = s.replace(/<[^>]*>/g, '');
    s = s.replace(/[\u0000-\u001f\u007f]/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    if (maxLen && s.length > maxLen) s = s.slice(0, maxLen).trim();
    return s;
  }

  function normalizePianoKeyId(raw) {
    var s = sanitizeQuizText(raw, 40);
    if (!s) return '';
    for (var i = 0; i < PIANO_STAGE_KEYS.length; i++) {
      if (PIANO_STAGE_KEYS[i].id === s || PIANO_STAGE_KEYS[i].label === s) return PIANO_STAGE_KEYS[i].id;
    }
    var head = s.split(/[\s(/（]/)[0]
      .replace(/♯/g, '#')
      .replace(/♭/g, 'b')
      .trim();
    var enharmonic = {
      'Db4': 'C#4', 'D#4': 'Eb4', 'Gb4': 'F#4', 'Ab4': 'G#4', 'A#4': 'Bb4',
      'C#': 'C#4', 'Db': 'C#4', 'Eb': 'Eb4', 'D#': 'Eb4', 'F#': 'F#4', 'Gb': 'F#4',
      'G#': 'G#4', 'Ab': 'G#4', 'Bb': 'Bb4', 'A#': 'Bb4',
      'C': 'C4', 'D': 'D4', 'E': 'E4', 'F': 'F4', 'G': 'G4', 'A': 'A4', 'B': 'B4'
    };
    var mapped = enharmonic[head] || head;
    for (var j = 0; j < PIANO_STAGE_KEYS.length; j++) {
      if (PIANO_STAGE_KEYS[j].id.toLowerCase() === mapped.toLowerCase()) return PIANO_STAGE_KEYS[j].id;
    }
    return '';
  }

  function staffStepToVexKey(clef, staffStep, acc) {
    var c = VALID_CLEFS.indexOf(clef) >= 0 ? clef : 'treble';
    var baseMap = { treble: 30, bass: 18, alto: 24, tenor: 22 }; // C0=0; E4=30, G2=18, F3=24, D3=22
    var diatonic = baseMap[c] + Math.round(Number(staffStep) || 0);
    var letters = ['c', 'd', 'e', 'f', 'g', 'a', 'b'];
    var octave = Math.floor(diatonic / 7);
    var letter = letters[((diatonic % 7) + 7) % 7];
    var cleanAcc = VALID_ACCS.indexOf(acc) >= 0 ? acc : '';
    return {
      clef: c,
      key: letter + cleanAcc + '/' + octave,
      baseKey: letter + '/' + octave,
      acc: cleanAcc
    };
  }

  function normalizeWorldSettings(raw) {
    var src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    var roundSecRaw = Number(src.roundSec);
    var revealSecRaw = Number(src.revealSec);
    return {
      roundSec: (Number.isFinite(roundSecRaw) && roundSecRaw >= 5 && roundSecRaw <= 60) ? Number(roundSecRaw.toFixed(1)) : 0,
      revealSec: (Number.isFinite(revealSecRaw) && revealSecRaw >= 1 && revealSecRaw <= 15) ? Number(revealSecRaw.toFixed(1)) : 0,
      escalate: src.escalate === true,
      shuffleQuestions: src.shuffleQuestions === true,
      shuffleOptions: src.shuffleOptions !== false,
      showLeaderboard: src.showLeaderboard !== false,
      autoAdvance: src.autoAdvance !== false,
      crowdTarget: normalizeCrowdTarget(src.crowdTarget)
    };
  }

  function buildMixPresetStages(items) {
    var list = Array.isArray(items) ? items : [];
    if (!list.length) {
      return MIX_ROTATION.map(function (m) {
        return { mode: m, questionIds: [], questionCount: 1 };
      });
    }
    var stageCount = Math.min(MIX_ROTATION.length, list.length);
    var stages = [];
    for (var i = 0; i < stageCount; i++) {
      stages.push({ mode: MIX_ROTATION[i], questionIds: [] });
    }
    for (var j = 0; j < list.length; j++) {
      var bucket = Math.min(stageCount - 1, Math.floor((j * stageCount) / list.length));
      stages[bucket].questionIds.push(list[j].id);
    }
    return stages;
  }

  function normalizeFreqArray(arr, maxLen) {
    if (!Array.isArray(arr) || !arr.length) return null;
    var out = [];
    for (var i = 0; i < arr.length && out.length < maxLen; i++) {
      var f = Number(arr[i]);
      if (Number.isFinite(f) && f >= 55 && f <= 2600) out.push(Number(f.toFixed(2)));
    }
    return out.length ? out : null;
  }

  function normalizeWorldQuiz(raw, opts) {
    var options = opts || {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'bad_quiz' };
    }
    var title = sanitizeQuizText(raw.title, 80);
    if (!title) return { ok: false, error: 'missing_title' };
    var brief = sanitizeQuizText(raw.brief, 240);
    var rawStatus = String(raw.status || 'draft').trim().toLowerCase();
    var status = options.forceDraft ? 'draft' : (rawStatus === 'ready' ? 'ready' : 'draft');

    if (!Array.isArray(raw.items) || raw.items.length < 1 || raw.items.length > 40) {
      return { ok: false, error: 'bad_items_count' };
    }

    var items = [];
    var seenIds = {};
    for (var i = 0; i < raw.items.length; i++) {
      var src = raw.items[i];
      if (!src || typeof src !== 'object' || Array.isArray(src)) {
        return { ok: false, error: 'bad_item_' + i };
      }
      var rawId = String(src.id || ('q' + (i + 1))).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || ('q' + (i + 1));
      var id = rawId;
      var suffix = 2;
      while (seenIds[id]) { id = rawId.slice(0, 34) + '_' + suffix; suffix++; }
      seenIds[id] = true;

      var qTitle = sanitizeQuizText(src.title, 120);
      if (!qTitle) return { ok: false, error: 'missing_item_title_' + id };

      var targets = Array.isArray(src.targets)
        ? src.targets.map(function (t) { return sanitizeQuizText(t, 40); }).filter(Boolean).slice(0, 7)
        : null;
      var decoys = Array.isArray(src.decoys)
        ? src.decoys.map(function (d) { return sanitizeQuizText(d, 40); }).filter(Boolean).slice(0, 7)
        : null;

      var rawOpts = Array.isArray(src.options) ? src.options : [];
      var cleanOpts = [];
      for (var oi = 0; oi < rawOpts.length && cleanOpts.length < 13; oi++) {
        var oStr = sanitizeQuizText(rawOpts[oi], 40);
        if (oStr && cleanOpts.indexOf(oStr) === -1) cleanOpts.push(oStr);
      }

      var ans = sanitizeQuizText(src.ans, 40);
      if (!cleanOpts.length && targets && targets.length && decoys && decoys.length) {
        cleanOpts = targets.concat(decoys).filter(function (v, idx, arr) { return arr.indexOf(v) === idx; }).slice(0, 13);
        if (!ans) ans = targets[0];
      }
      if (!cleanOpts.length && ans && normalizePianoKeyId(ans)) {
        cleanOpts = [ans];
      }
      if (!cleanOpts.length || !ans || cleanOpts.indexOf(ans) === -1) {
        return { ok: false, error: 'bad_item_options_' + id };
      }

      var item = {
        id: id,
        title: qTitle,
        options: cleanOpts,
        ans: ans
      };

      var clefStr = String(src.clef || '').trim().toLowerCase();
      if (VALID_CLEFS.indexOf(clefStr) >= 0) item.clef = clefStr;
      if (src.staffStep !== undefined && src.staffStep !== null && src.staffStep !== '') {
        var stepNum = Math.round(Number(src.staffStep));
        if (Number.isFinite(stepNum) && stepNum >= -10 && stepNum <= 18) item.staffStep = stepNum;
      }
      var accStr = String(src.acc == null ? '' : src.acc).trim().replace(/♯/g, '#').replace(/♭/g, 'b');
      if (accStr && VALID_ACCS.indexOf(accStr) >= 0) item.acc = accStr;
      var ksStr = String(src.keySig || '').trim();
      if (ksStr && VALID_KEY_SIGS.indexOf(ksStr) >= 0) item.keySig = ksStr;
      var durStr = String(src.duration || '').trim().toLowerCase();
      if (durStr && VALID_DURATIONS.indexOf(durStr) >= 0) item.duration = durStr;

      var audioArr = normalizeFreqArray(src.audio, 8);
      if (audioArr) item.audio = audioArr;
      var seqArr = normalizeFreqArray(src.seq, 8);
      if (seqArr) item.seq = seqArr;
      var chordArr = normalizeFreqArray(src.chord, 6);
      if (chordArr) item.chord = chordArr;
      if (targets && targets.length) item.targets = targets;
      if (decoys && decoys.length) item.decoys = decoys;

      items.push(item);
    }

    var itemById = {};
    items.forEach(function (it) { itemById[it.id] = it; });

    var stages = [];
    if (Array.isArray(raw.stages) && raw.stages.length > 0) {
      if (raw.stages.length > 12) return { ok: false, error: 'too_many_stages' };
      for (var si = 0; si < raw.stages.length; si++) {
        var st = raw.stages[si];
        if (!st || typeof st !== 'object') return { ok: false, error: 'bad_stage_' + si };
        var stMode = String(st.mode || '').trim().toLowerCase();
        if (SCORED_MODES.indexOf(stMode) === -1) return { ok: false, error: 'bad_stage_mode_' + si };
        var qIds = Array.isArray(st.questionIds)
          ? st.questionIds.map(function (q) { return String(q || '').trim(); }).filter(function (q) { return !!itemById[q]; })
          : [];
        if (!qIds.length) {
          if (raw.stages.length === 1) qIds = items.map(function (it) { return it.id; });
          else return { ok: false, error: 'empty_stage_' + si };
        }
        // Validate per-mode option requirements on bound items
        for (var qi = 0; qi < qIds.length; qi++) {
          var bound = itemById[qIds[qi]];
          if (stMode === 'gates' || stMode === 'freeze' || stMode === 'turntable') {
            if (bound.options.length !== 4) return { ok: false, error: 'stage_requires_4_options_' + bound.id };
          } else if (stMode === 'tiles') {
            if (bound.options.length < 2 || bound.options.length > 9) return { ok: false, error: 'tiles_options_range_' + bound.id };
          } else if (stMode === 'piano') {
            if (!normalizePianoKeyId(bound.ans)) return { ok: false, error: 'piano_invalid_key_' + bound.id };
          } else if (stMode === 'crown') {
            var hasGood = (bound.targets && bound.targets.length > 0) || !!bound.ans;
            var hasBad = (bound.decoys && bound.decoys.length > 0) || bound.options.length >= 2;
            if (!hasGood || !hasBad) return { ok: false, error: 'crown_needs_targets_decoys_' + bound.id };
          }
        }
        stages.push({ mode: stMode, questionIds: qIds });
      }
    } else {
      // Infer clean default single stage when stages omitted
      var allFour = items.every(function (it) { return it.options.length === 4; });
      var allTiles = items.every(function (it) { return it.options.length >= 2 && it.options.length <= 9; });
      var allPiano = items.every(function (it) { return !!normalizePianoKeyId(it.ans); });
      var defaultMode = allTiles ? 'tiles' : (allPiano ? 'piano' : (allFour ? 'gates' : 'tiles'));
      stages = [{ mode: defaultMode, questionIds: items.map(function (it) { return it.id; }) }];
    }

    var settings = normalizeWorldSettings(raw.settings);
    return {
      ok: true,
      quiz: {
        title: title,
        brief: brief,
        status: status,
        items: items,
        stages: stages,
        settings: settings
      }
    };
  }

  function resolveStagesForModeState(modeState) {
    if (modeState && Array.isArray(modeState.stages) && modeState.stages.length > 0) {
      var clean = [];
      for (var i = 0; i < modeState.stages.length; i++) {
        var st = modeState.stages[i];
        if (st && SCORED_MODES.indexOf(st.mode) >= 0) {
          clean.push({
            mode: st.mode,
            questionIds: Array.isArray(st.questionIds) ? st.questionIds.slice() : [],
            questionCount: Math.max(0, Math.floor(Number(st.questionCount) || 0))
          });
        }
      }
      if (clean.length) return clean;
    }
    var m = (modeState && SCORED_MODES.indexOf(modeState.mode) >= 0) ? modeState.mode : 'tiles';
    return [{ mode: m, questionIds: [], questionCount: DEFAULT_STAGE_QUESTIONS }];
  }

  function getStageQuestionOrder(modeState, stageIndex) {
    var stages = resolveStagesForModeState(modeState);
    var stage = stages[stageIndex] || stages[0];
    var snap = modeState && modeState.quizSnapshot;
    if (snap && Array.isArray(snap.items) && snap.items.length > 0) {
      var ids = (stage.questionIds && stage.questionIds.length)
        ? stage.questionIds.slice()
        : snap.items.map(function (it) { return it.id; });
      var settings = normalizeWorldSettings(modeState.settings);
      if (settings.shuffleQuestions && ids.length > 1) {
        var baseSeed = (Number(modeState.seed) >>> 0) || 12345;
        var qRng = createSeededRng(hashSeed(baseSeed + ':stage:' + stageIndex));
        ids = shuffleWithRng(ids, qRng);
      }
      return ids;
    }
    return null;
  }

  function getStageQuestionCount(modeState, stageIndex) {
    var order = getStageQuestionOrder(modeState, stageIndex);
    if (order) return order.length;
    var stages = resolveStagesForModeState(modeState);
    var stage = stages[stageIndex] || stages[0];
    if (stage.questionCount > 0) return stage.questionCount;
    return DEFAULT_STAGE_QUESTIONS;
  }

  function computeSyncedRound(modeState, syncedNowMs) {
    var ms = modeState || {};
    var roomPhase = ms.phase || (ms.mode === 'free' ? 'free' : (ms.stages ? 'lobby' : 'playing'));
    var mode = (ms.mode && MODE_CONFIG[ms.mode]) ? ms.mode : 'tiles';

    if (mode === 'free' || roomPhase === 'free') {
      return {
        roomPhase: 'free',
        mode: 'free',
        effectiveMode: 'free',
        phase: 'idle',
        roundNum: 0,
        stageIndex: 0,
        stageCount: 0,
        questionIndex: 0,
        questionCount: 0,
        showRound: 0,
        showNumber: 1,
        isFinale: false,
        escalation: ESCALATION_TIERS[0],
        timeLeft: 0,
        progress: 0,
        turntableAngle: 0,
        roundSeed: 0,
        roundKey: 'free',
        waitingForHostNext: false
      };
    }

    var hasStages = Array.isArray(ms.stages) && ms.stages.length > 0;
    var seq = Number(ms.seq) || 1;
    var baseSeed = (Number(ms.seed) >>> 0) || 12345;

    // Classroom stage-locked workflow (lobby / playing / between / done)
    if (hasStages || roomPhase === 'lobby' || roomPhase === 'between' || roomPhase === 'done' || ms.quizSnapshot) {
      var stages = resolveStagesForModeState(ms);
      var stageCount = stages.length;
      var stageIndex = Math.max(0, Math.min(stageCount - 1, Math.floor(Number(ms.stageIndex) || 0)));
      var activeStage = stages[stageIndex] || stages[0];
      var lockedMode = activeStage.mode;
      var totalQ = getStageQuestionCount(ms, stageIndex);
      var settings = normalizeWorldSettings(ms.settings);

      if (roomPhase === 'lobby') {
        return {
          roomPhase: 'lobby',
          mode: lockedMode,
          effectiveMode: lockedMode,
          phase: 'lobby',
          roundNum: 0,
          stageIndex: 0,
          stageCount: stageCount,
          questionIndex: 0,
          questionCount: totalQ,
          showRound: 1,
          showNumber: 1,
          isFinale: false,
          escalation: ESCALATION_TIERS[0],
          timeLeft: 0,
          progress: 0,
          turntableAngle: 0,
          roundSeed: 0,
          roundKey: 'lobby',
          waitingForHostNext: false
        };
      }

      if (roomPhase === 'between') {
        var nextStage = stages[stageIndex + 1] || null;
        return {
          roomPhase: 'between',
          mode: lockedMode,
          effectiveMode: lockedMode,
          nextStageMode: nextStage ? nextStage.mode : null,
          phase: 'between',
          roundNum: totalQ,
          stageIndex: stageIndex,
          stageCount: stageCount,
          questionIndex: totalQ,
          questionCount: totalQ,
          showRound: stageIndex + 1,
          showNumber: 1,
          isFinale: false,
          escalation: ESCALATION_TIERS[0],
          timeLeft: 0,
          progress: 0,
          turntableAngle: 0,
          roundSeed: 0,
          roundKey: seq + '_between_' + stageIndex,
          waitingForHostNext: true
        };
      }

      if (roomPhase === 'done') {
        return {
          roomPhase: 'done',
          mode: lockedMode,
          effectiveMode: lockedMode,
          phase: 'done',
          roundNum: totalQ,
          stageIndex: stageIndex,
          stageCount: stageCount,
          questionIndex: totalQ,
          questionCount: totalQ,
          showRound: stageCount,
          showNumber: 1,
          isFinale: false,
          escalation: ESCALATION_TIERS[0],
          timeLeft: 0,
          progress: 0,
          turntableAngle: 0,
          roundSeed: 0,
          roundKey: seq + '_done',
          waitingForHostNext: false
        };
      }

      // Active locked stage: roomPhase === 'playing'
      var mCfg = MODE_CONFIG[lockedMode] || MODE_CONFIG.tiles;
      var baseRoundSec = settings.roundSec > 0 ? settings.roundSec : mCfg.roundSec;
      var baseRevealSec = settings.revealSec > 0 ? settings.revealSec : mCfg.revealSec;

      if (!settings.autoAdvance) {
        var manualQ = Math.max(0, Math.min(Math.max(0, totalQ - 1), Math.floor(Number(ms.questionIndex) || 0)));
        var mEsc = settings.escalate ? computeEscalation(manualQ) : ESCALATION_TIERS[0];
        var mRoundSec = settings.escalate ? Math.max(4.5, Number((baseRoundSec * mEsc.timerFactor).toFixed(2))) : baseRoundSec;
        var qEpoch = Number(ms.questionEpochMs) || Number(ms.epochMs) || 0;
        var qElapsed = Math.max(0, (syncedNowMs - qEpoch) / 1000);
        var mPhase = qElapsed < mRoundSec ? 'countdown' : 'reveal';
        var mTimeLeft = mPhase === 'countdown' ? (mRoundSec - qElapsed) : 0;
        var mProg = mPhase === 'countdown' ? Math.max(0, Math.min(1, 1 - qElapsed / mRoundSec)) : 0;
        var mRoundSeed = hashSeed(baseSeed + ':s' + stageIndex + ':q' + manualQ);
        var mTurnAngle = (qElapsed * ARENA_METRICS.turntableOmega * mEsc.speedMult) % (Math.PI * 2);
        return {
          roomPhase: 'playing',
          mode: lockedMode,
          effectiveMode: lockedMode,
          phase: mPhase,
          roundNum: manualQ,
          stageIndex: stageIndex,
          stageCount: stageCount,
          questionIndex: manualQ,
          questionCount: totalQ,
          showRound: stageIndex + 1,
          showNumber: 1,
          isFinale: stageCount > 1 && stageIndex === stageCount - 1,
          escalation: mEsc,
          timeLeft: mTimeLeft,
          progress: mProg,
          roundElapsedSec: qElapsed,
          turntableAngle: mTurnAngle,
          roundSeed: mRoundSeed,
          roundKey: seq + '_s' + stageIndex + '_q' + manualQ,
          waitingForHostNext: mPhase === 'reveal'
        };
      }

      // Auto-advance within the locked stage (never changes mode mid-stage!)
      var stageEpoch = Number(ms.epochMs) || 0;
      var stageElapsed = Math.max(0, (syncedNowMs - stageEpoch) / 1000);
      var qCursor = 0;
      var tCursor = 0;
      var found = false;
      var activeEsc = ESCALATION_TIERS[0];
      var activeRDur = baseRoundSec;

      for (var q = 0; q < totalQ; q++) {
        var qEsc = settings.escalate ? computeEscalation(q) : ESCALATION_TIERS[0];
        var rDur = settings.escalate ? Math.max(4.5, Number((baseRoundSec * qEsc.timerFactor).toFixed(2))) : baseRoundSec;
        var cDur = rDur + baseRevealSec;
        if (stageElapsed < tCursor + cDur) {
          qCursor = q;
          activeEsc = qEsc;
          activeRDur = rDur;
          found = true;
          break;
        }
        tCursor += cDur;
      }

      if (!found) {
        var endedAgo = Math.max(0, stageElapsed - tCursor);
        var hasMoreStages = stageIndex + 1 < stageCount;
        var nextPhase = hasMoreStages ? 'between' : 'done';
        return {
          roomPhase: nextPhase,
          mode: lockedMode,
          effectiveMode: lockedMode,
          nextStageMode: hasMoreStages ? stages[stageIndex + 1].mode : null,
          phase: nextPhase,
          roundNum: totalQ,
          stageIndex: stageIndex,
          stageCount: stageCount,
          questionIndex: totalQ,
          questionCount: totalQ,
          lastQuestionIndex: Math.max(0, totalQ - 1),
          lastRoundKey: seq + '_s' + stageIndex + '_q' + Math.max(0, totalQ - 1),
          endedAgoSec: endedAgo,
          showRound: stageIndex + 1,
          showNumber: 1,
          isFinale: false,
          escalation: ESCALATION_TIERS[0],
          timeLeft: 0,
          progress: 0,
          roundElapsedSec: endedAgo,
          turntableAngle: 0,
          roundSeed: 0,
          roundKey: hasMoreStages ? (seq + '_between_' + stageIndex) : (seq + '_done'),
          waitingForHostNext: hasMoreStages
        };
      }

      var inCycle = Math.max(0, stageElapsed - tCursor);
      var cycleSec = activeRDur + baseRevealSec;
      var rPhase = inCycle < activeRDur ? 'countdown' : 'reveal';
      var rTimeLeft = rPhase === 'countdown' ? (activeRDur - inCycle) : (cycleSec - inCycle);
      var rProgress = rPhase === 'countdown' ? Math.max(0, Math.min(1, 1 - inCycle / activeRDur)) : 0;
      var sRoundSeed = hashSeed(baseSeed + ':s' + stageIndex + ':q' + qCursor);
      var sTurnAngle = (stageElapsed * ARENA_METRICS.turntableOmega * activeEsc.speedMult) % (Math.PI * 2);

      return {
        roomPhase: 'playing',
        mode: lockedMode,
        effectiveMode: lockedMode,
        phase: rPhase,
        roundNum: qCursor,
        stageIndex: stageIndex,
        stageCount: stageCount,
        questionIndex: qCursor,
        questionCount: totalQ,
        showRound: stageIndex + 1,
        showNumber: 1,
        isFinale: stageCount > 1 && stageIndex === stageCount - 1,
        escalation: activeEsc,
        timeLeft: rTimeLeft,
        progress: rProgress,
        roundElapsedSec: inCycle,
        turntableAngle: sTurnAngle,
        roundSeed: sRoundSeed,
        roundKey: seq + '_s' + stageIndex + '_q' + qCursor,
        waitingForHostNext: false
      };
    }

    // Legacy continuous mode compatibility (for older direct unit calls without stages)
    var cfg = MODE_CONFIG[mode];
    var epochMs = Number(ms.epochMs) || 0;
    var elapsed = Math.max(0, (syncedNowMs - epochMs) / 1000);
    var roundNum = 0;
    var tCur = 0;
    var maxRamp = ESCALATION_TIERS.length - 1;
    while (roundNum < maxRamp) {
      var escLoop = ESCALATION_TIERS[roundNum];
      var legRDur = Math.max(4.5, Number((cfg.roundSec * escLoop.timerFactor).toFixed(2)));
      var legCDur = legRDur + cfg.revealSec;
      if (elapsed < tCur + legCDur) break;
      tCur += legCDur;
      roundNum++;
    }
    if (roundNum >= maxRamp) {
      var maxEsc = ESCALATION_TIERS[maxRamp];
      var maxRDur = Math.max(4.5, Number((cfg.roundSec * maxEsc.timerFactor).toFixed(2)));
      var maxCDur = maxRDur + cfg.revealSec;
      var extraRounds = Math.floor((elapsed - tCur) / maxCDur);
      roundNum += extraRounds;
      tCur += extraRounds * maxCDur;
    }
    var esc = computeEscalation(roundNum);
    var activeRoundSec = Math.max(4.5, Number((cfg.roundSec * esc.timerFactor).toFixed(2)));
    var legCycleSec = activeRoundSec + cfg.revealSec;
    var legInCycle = Math.max(0, elapsed - tCur);
    var phase = legInCycle < activeRoundSec ? 'countdown' : 'reveal';
    var timeLeft = phase === 'countdown' ? (activeRoundSec - legInCycle) : (legCycleSec - legInCycle);
    var progress = phase === 'countdown' ? Math.max(0, Math.min(1, 1 - legInCycle / activeRoundSec)) : 0;
    var roundSeed = (baseSeed + Math.imul(roundNum + 1, 2654435761)) >>> 0;
    var showRound = (roundNum % 5) + 1;
    var showNumber = Math.floor(roundNum / 5) + 1;
    var isFinale = showRound === 5;
    var effectiveMode = mode === 'mix' ? MIX_ROTATION[roundNum % MIX_ROTATION.length] : mode;
    var turntableAngle = (elapsed * ARENA_METRICS.turntableOmega * esc.speedMult) % (Math.PI * 2);

    return {
      roomPhase: 'playing',
      mode: mode,
      effectiveMode: effectiveMode,
      phase: phase,
      roundNum: roundNum,
      stageIndex: 0,
      stageCount: 1,
      questionIndex: roundNum,
      questionCount: 0,
      showRound: showRound,
      showNumber: showNumber,
      isFinale: isFinale,
      escalation: esc,
      timeLeft: timeLeft,
      progress: progress,
      roundElapsedSec: legInCycle,
      turntableAngle: turntableAngle,
      roundSeed: roundSeed,
      roundKey: seq + '_' + mode + '_' + roundNum,
      waitingForHostNext: false
    };
  }

  function filterByDifficulty(items, levelOrTier) {
    if (typeof levelOrTier === 'number') {
      if (levelOrTier <= 1) {
        var bOnly = items.filter(function (it) { return it.level === 'basic'; });
        return bOnly.length ? bOnly : items;
      }
      if (levelOrTier >= 4) {
        var aOnly = items.filter(function (it) { return it.level === 'advanced'; });
        return aOnly.length ? aOnly : items;
      }
      return items;
    }
    if (levelOrTier === 'advanced') return items;
    var basicOnly = items.filter(function (it) { return it.level === 'basic'; });
    return basicOnly.length ? basicOnly : items;
  }

  var MIXED_TOPIC_ORDER = ['notes', 'rhythm', 'ear', 'terms'];

  function bankForMixedQuestion(questionIndex) {
    var q = Math.max(0, Math.floor(Number(questionIndex) || 0));
    return MIXED_TOPIC_ORDER[q % MIXED_TOPIC_ORDER.length];
  }

  function generateRoundChallenge(effectiveMode, topic, levelOrTier, roundSeed, opts) {
    var rng = createSeededRng(roundSeed || 1);
    var normTopic = TOPIC_META[topic] ? topic : 'mixed';
    var diffArg = (typeof levelOrTier === 'number') ? levelOrTier : (LEVEL_META[levelOrTier] ? levelOrTier : 1);
    var shuffleOpt = !(opts && opts.shuffleOptions === false);

    if (effectiveMode === 'piano') {
      var pPool = filterByDifficulty(PIANO_QUESTIONS, diffArg);
      var pq = pPool[Math.floor(rng() * pPool.length)];
      var keyDef = PIANO_STAGE_KEYS.find(function (k) { return k.id === pq.keyId; }) || PIANO_STAGE_KEYS[0];
      return {
        mode: 'piano',
        badge: '🎹 巨型琴鍵階梯賽',
        title: pq.title,
        sub: MODE_CONFIG.piano.sub,
        ans: keyDef.label,
        targetKeyId: keyDef.id,
        options: PIANO_STAGE_KEYS.map(function (k) { return k.label; }),
        correctIndex: PIANO_STAGE_KEYS.findIndex(function (k) { return k.id === keyDef.id; }),
        clef: pq.clef || null,
        staffStep: typeof pq.staffStep === 'number' ? pq.staffStep : null,
        acc: pq.acc || '',
        chord: pq.chord || null,
        seq: pq.seq || null,
        audio: pq.audio || null
      };
    }

    if (effectiveMode === 'crown') {
      var crownPool = filterByDifficulty(CROWN_CHALLENGES, diffArg);
      var ch = crownPool[Math.floor(rng() * crownPool.length)];
      var rawOrbs = [];
      ch.targets.slice(0, 7).forEach(function (t) { rawOrbs.push({ label: t, good: true }); });
      ch.decoys.slice(0, 7).forEach(function (d) { rawOrbs.push({ label: d, good: false }); });
      var orderedOrbs = shuffleOpt ? shuffleWithRng(rawOrbs, rng) : rawOrbs;
      var shuffledOrbs = orderedOrbs.map(function (item, idx) {
        var ring = idx < 7 ? 0 : 1;
        var posInRing = idx < 7 ? idx : (idx - 7);
        var ang = (posInRing / 7) * Math.PI * 2 + ring * 0.45 + (rng() - 0.5) * 0.18;
        var rad = ring === 0 ? 11.4 : 17.6;
        return {
          label: item.label,
          good: item.good,
          freq: labelToFreq(item.label, idx),
          x: Number((Math.cos(ang) * rad).toFixed(2)),
          z: Number((Math.sin(ang) * rad).toFixed(2))
        };
      });
      return {
        mode: 'crown',
        badge: '👑 金字塔皇冠山丘',
        title: ch.title,
        sub: MODE_CONFIG.crown.sub,
        orbs: shuffledOrbs
      };
    }

    var qIndex = Math.max(0, Math.floor(Number(opts && opts.questionIndex) || 0));
    var sourceTopic = normTopic;
    var bank = [];
    if (normTopic === 'mixed') {
      sourceTopic = bankForMixedQuestion(qIndex);
      bank = filterByDifficulty(QUESTION_BANK[sourceTopic], diffArg);
    } else {
      bank = filterByDifficulty(QUESTION_BANK[normTopic] || QUESTION_BANK.notes, diffArg);
    }

    var q = normTopic === 'mixed'
      ? bank[Math.floor(qIndex / MIXED_TOPIC_ORDER.length) % bank.length]
      : bank[Math.floor(rng() * bank.length)];
    var distractors = shuffleWithRng(
      q.pool.filter(function (opt) { return opt !== q.ans; }),
      rng
    );

    var optionCount = (effectiveMode === 'gates' || effectiveMode === 'freeze' || effectiveMode === 'turntable')
      ? 4
      : 9;
    var chosen = [q.ans].concat(distractors.slice(0, optionCount - 1));
    while (chosen.length < optionCount) chosen.push('♪');
    var options = shuffleOpt ? shuffleWithRng(chosen, rng) : chosen.slice();

    return {
      mode: effectiveMode,
      badge: MODE_CONFIG[effectiveMode] ? (MODE_CONFIG[effectiveMode].short + ' · ' + TOPIC_META[normTopic].badge) : TOPIC_META[normTopic].badge,
      title: q.title,
      sub: MODE_CONFIG[effectiveMode] ? MODE_CONFIG[effectiveMode].sub : '',
      ans: q.ans,
      options: options,
      correctIndex: options.indexOf(q.ans),
      clef: q.clef || null,
      staffStep: typeof q.staffStep === 'number' ? q.staffStep : null,
      acc: q.acc || '',
      chord: q.chord || null,
      seq: q.seq || null,
      audio: q.audio || null,
      sourceTopic: sourceTopic
    };
  }

  function resolveSnapshotChallenge(item, effectiveMode, roundSeed, shuffleOptions, quizTitle) {
    var rng = createSeededRng(roundSeed || 1);
    var doShuffle = shuffleOptions !== false;
    var modeCfg = MODE_CONFIG[effectiveMode] || MODE_CONFIG.tiles;
    var badgeText = (modeCfg.short || effectiveMode) + (quizTitle ? (' · ' + quizTitle) : ' · 自訂題庫');

    if (effectiveMode === 'piano') {
      var keyId = normalizePianoKeyId(item.ans);
      var keyDef = PIANO_STAGE_KEYS.find(function (k) { return k.id === keyId; }) || PIANO_STAGE_KEYS[0];
      return {
        mode: 'piano',
        itemId: item.id,
        badge: badgeText,
        title: item.title,
        sub: modeCfg.sub,
        ans: keyDef.label,
        targetKeyId: keyDef.id,
        options: PIANO_STAGE_KEYS.map(function (k) { return k.label; }),
        correctIndex: PIANO_STAGE_KEYS.findIndex(function (k) { return k.id === keyDef.id; }),
        clef: item.clef || null,
        staffStep: typeof item.staffStep === 'number' ? item.staffStep : null,
        acc: item.acc || '',
        keySig: item.keySig || '',
        duration: item.duration || '',
        chord: item.chord || null,
        seq: item.seq || null,
        audio: item.audio || null
      };
    }

    if (effectiveMode === 'crown') {
      var tList = (Array.isArray(item.targets) && item.targets.length) ? item.targets : [item.ans];
      var dList = (Array.isArray(item.decoys) && item.decoys.length)
        ? item.decoys
        : item.options.filter(function (o) { return o !== item.ans; });
      if (!dList.length) dList = ['干擾項'];
      var rawOrbs = [];
      for (var ti = 0; ti < 7; ti++) rawOrbs.push({ label: tList[ti % tList.length], good: true });
      for (var di = 0; di < 7; di++) rawOrbs.push({ label: dList[di % dList.length], good: false });
      var ordered = doShuffle ? shuffleWithRng(rawOrbs, rng) : rawOrbs;
      var orbs = ordered.map(function (entry, idx) {
        var ring = idx < 7 ? 0 : 1;
        var posInRing = idx < 7 ? idx : (idx - 7);
        var ang = (posInRing / 7) * Math.PI * 2 + ring * 0.45 + (rng() - 0.5) * 0.18;
        var rad = ring === 0 ? 11.4 : 17.6;
        return {
          label: entry.label,
          good: entry.good,
          freq: labelToFreq(entry.label, idx),
          x: Number((Math.cos(ang) * rad).toFixed(2)),
          z: Number((Math.sin(ang) * rad).toFixed(2))
        };
      });
      return {
        mode: 'crown',
        itemId: item.id,
        badge: badgeText,
        title: item.title,
        sub: modeCfg.sub,
        ans: item.ans,
        orbs: orbs,
        clef: item.clef || null,
        staffStep: typeof item.staffStep === 'number' ? item.staffStep : null,
        acc: item.acc || '',
        keySig: item.keySig || '',
        duration: item.duration || '',
        chord: item.chord || null,
        seq: item.seq || null,
        audio: item.audio || null
      };
    }

    var isFour = (effectiveMode === 'gates' || effectiveMode === 'freeze' || effectiveMode === 'turntable');
    var maxOpts = isFour ? 4 : 9;
    var baseOpts = Array.isArray(item.options) ? item.options.slice(0, maxOpts) : [item.ans];
    if (baseOpts.indexOf(item.ans) === -1) {
      if (baseOpts.length >= maxOpts) baseOpts[maxOpts - 1] = item.ans;
      else baseOpts.push(item.ans);
    }
    if (isFour) {
      while (baseOpts.length < 4) baseOpts.push('♪');
    }
    var finalOpts = doShuffle ? shuffleWithRng(baseOpts, rng) : baseOpts.slice();
    return {
      mode: effectiveMode,
      itemId: item.id,
      badge: badgeText,
      title: item.title,
      sub: modeCfg.sub,
      ans: item.ans,
      options: finalOpts,
      correctIndex: finalOpts.indexOf(item.ans),
      clef: item.clef || null,
      staffStep: typeof item.staffStep === 'number' ? item.staffStep : null,
      acc: item.acc || '',
      keySig: item.keySig || '',
      duration: item.duration || '',
      chord: item.chord || null,
      seq: item.seq || null,
      audio: item.audio || null
    };
  }

  function resolveSyncedChallenge(modeState, roundInfo) {
    if (!roundInfo || roundInfo.roomPhase === 'lobby' || roundInfo.roomPhase === 'between' || roundInfo.roomPhase === 'done' || roundInfo.effectiveMode === 'free') {
      return null;
    }
    var ms = modeState || {};
    var settings = normalizeWorldSettings(ms.settings);
    var snap = ms.quizSnapshot;
    if (snap && Array.isArray(snap.items) && snap.items.length > 0) {
      var order = getStageQuestionOrder(ms, roundInfo.stageIndex || 0);
      var qIdx = Math.max(0, Math.floor(Number(roundInfo.questionIndex) || 0));
      var targetId = order && order.length ? order[qIdx % order.length] : snap.items[0].id;
      var item = snap.items.find(function (it) { return it.id === targetId; }) || snap.items[0];
      return resolveSnapshotChallenge(item, roundInfo.effectiveMode, roundInfo.roundSeed, settings.shuffleOptions, snap.title || '');
    }
    var diffArg = settings.escalate
      ? ((roundInfo.escalation && roundInfo.escalation.tier) || 1)
      : (ms.level === 'basic' || ms.level === 'advanced' ? ms.level : 'advanced');
    return generateRoundChallenge(roundInfo.effectiveMode, ms.topic || 'mixed', diffArg, roundInfo.roundSeed, {
      shuffleOptions: settings.shuffleOptions,
      questionIndex: roundInfo.questionIndex
    });
  }

  function checkSweeperCollision(px, pz, py, sw, playerRadius, barRadius) {
    if (py > 1.25 || py < -1.0) return { hit: false, pushX: 0, pushZ: 0 };
    var pRad = playerRadius || 0.52;
    var bRad = barRadius || 0.30;
    var dx = px - sw.x;
    var dz = pz - sw.z;
    var dirX = Math.cos(sw.angle);
    var dirZ = -Math.sin(sw.angle);
    var proj = Math.max(-sw.len, Math.min(sw.len, dx * dirX + dz * dirZ));
    var closestX = proj * dirX;
    var closestZ = proj * dirZ;
    var distSq = (dx - closestX) * (dx - closestX) + (dz - closestZ) * (dz - closestZ);
    var minDist = pRad + bRad;
    if (distSq > minDist * minDist) return { hit: false, pushX: 0, pushZ: 0 };

    var sign = (sw.speed >= 0 ? 1 : -1) * (proj >= 0 ? 1 : -1);
    var tanX = -dirZ * sign;
    var tanZ = dirX * sign;
    var outLen = Math.hypot(dx, dz) || 1;
    var pushX = tanX * 13.5 + (dx / outLen) * 4.5;
    var pushZ = tanZ * 13.5 + (dz / outLen) * 4.5;
    return { hit: true, pushX: pushX, pushZ: pushZ };
  }

  /**
   * Tiles-mode center square is a pit only during a live round that still has
   * answer tiles. Lobby / between / done clear those tiles but keep
   * effectiveMode === 'tiles', so the island deck must stay solid there.
   */
  function tilesPitIsOpen(ctx) {
    var c = ctx || {};
    if (c.effectiveMode !== 'tiles') return false;
    if (c.mode === 'free') return false;
    var phase = c.roomPhase || 'playing';
    if (phase === 'lobby' || phase === 'between' || phase === 'done' || phase === 'free') return false;
    return (Number(c.tileCount) || 0) > 0;
  }

  /**
   * Floor Y inside the island, or null over a real abyss (island rim, or the
   * live tiles pit). Waiting phases and an empty tile arena stay at deck 0.
   * ctx.tiles / pianoKeys / freezeZones are the live colliders; crownActive
   * is true only while the pyramid is built.
   */
  function resolveSurfaceHeight(x, z, currentY, ctx) {
    var c = ctx || {};
    var m = ARENA_METRICS;
    if (Math.hypot(x, z) > m.islandRadius - 0.5) return null;
    var eff = c.effectiveMode;
    var y = Number(currentY);
    if (y !== y) y = 0;

    if (eff === 'tiles' && c.mode !== 'free') {
      var tiles = c.tiles || [];
      var halfTile = m.tileSize * 0.52;
      for (var i = 0; i < tiles.length; i++) {
        var t = tiles[i];
        if (!t.dropped && Math.abs(x - t.x) <= halfTile && Math.abs(z - t.z) <= halfTile) return 0.62;
      }
      if (tilesPitIsOpen({
        effectiveMode: eff,
        mode: c.mode,
        roomPhase: c.roomPhase,
        tileCount: tiles.length
      }) && Math.abs(x) <= m.tilePitHalf && Math.abs(z) <= m.tilePitHalf) return null;
      return 0;
    }

    var keys = c.pianoKeys;
    if (eff === 'piano' && keys && keys.length) {
      for (var k = keys.length - 1; k >= 0; k--) {
        var key = keys[k];
        if (key.sunk) continue;
        if (Math.abs(x - key.x) <= key.w * 0.52 && Math.abs(z - key.z) <= key.d * 0.52) {
          if (y >= key.topY - 0.68) return key.topY;
          return 0;
        }
      }
      return 0;
    }

    if (eff === 'crown' && c.crownActive) {
      var r = Math.hypot(x, z);
      var tiers = m.crownTiers;
      for (var ti = tiers.length - 1; ti >= 0; ti--) {
        var tier = tiers[ti];
        if (r <= tier.radius && y >= tier.height - 0.72) return tier.height;
      }
      return 0;
    }

    var zones = c.freezeZones;
    if (eff === 'freeze' && zones && zones.length) {
      for (var zi = 0; zi < zones.length; zi++) {
        var zn = zones[zi];
        if (Math.hypot(x - zn.x, z - zn.z) <= zn.radius + 0.25) return zn.topY;
      }
      return 0;
    }

    if (eff === 'gates' && c.gatesActive && Math.abs(x) <= 17.5 && Math.abs(z + 13.5) <= 2.1) return 0.45;
    if (eff === 'turntable' && c.turntableActive && Math.hypot(x, z) <= m.turntableRadius) return 0.36;
    return 0;
  }

  function shouldJumpTilePit(x, z, nextX, nextZ, groundHere, groundAhead, pitOpen, onFloor) {
    if (!onFloor || !pitOpen || groundHere === null || groundAhead !== null) return false;
    var h = ARENA_METRICS.tilePitHalf;
    return Math.abs(nextX) <= h && Math.abs(nextZ) <= h;
  }

  /** Horizontal boost sized to the tiles-pit air time (vy 11.4, gravity 28.5). */
  function tilePitJumpImpulse(x, z, tx, tz) {
    var dx = tx - x;
    var dz = tz - z;
    var d = Math.hypot(dx, dz) || 1;
    var air = 0.8;
    var travel = Math.min(d, 9.2);
    var speed = Math.max(7.2, travel / air);
    return { vx: (dx / d) * speed, vz: (dz / d) * speed, vy: 11.4 };
  }

  function desiredBotCount(targetCrowd, remoteCount) {
    var target = Math.floor(Number(targetCrowd) || 0);
    if (target <= 0) return 0;
    var remote = Math.max(0, Math.floor(Number(remoteCount) || 0));
    return Math.max(0, Math.min(49, target - 1 - remote));
  }

  // Server score replaces the local total only when no claim is still queued,
  // or when the server says this client reconnected and must restore.
  function applySyncedSelfScore(localScore, serverScore, pendingClaimCount, reconnected) {
    if (reconnected) return Number(serverScore) || 0;
    if ((Number(pendingClaimCount) || 0) === 0 && typeof serverScore === 'number') {
      return Number(serverScore) || 0;
    }
    return Number(localScore) || 0;
  }

  /**
   * Lift someone who is already below the deck or off the island back onto
   * solid ground. Used when a waiting phase closes the tiles pit.
   */
  function pullOntoWaitingDeck(x, z, y, slotIndex) {
    var inside = Math.hypot(x, z) <= ARENA_METRICS.islandRadius - 0.5;
    if (y >= -0.2 && inside) return null;
    var nx = x;
    var nz = z;
    if (!inside || y < -1) {
      var sp = computeSpawnSlot(slotIndex || 0, 'tiles');
      nx = sp.x;
      nz = sp.z;
    }
    return { x: nx, z: nz, y: 0.4, vy: 0 };
  }

  // First question of a stage starts this long after the host presses Start.
  // cloudflare/noteschallenge-auth/worker.js WORLD_STAGE_LOAD_MS must match.
  var STAGE_LOAD_MS = 1600;

  return {
    STAGE_LOAD_MS: STAGE_LOAD_MS,
    CLASSROOM_CROWD_DEFAULT: CLASSROOM_CROWD_DEFAULT,
    normalizeCrowdTarget: normalizeCrowdTarget,
    botDisplayName: botDisplayName,
    buildPartyStandings: buildPartyStandings,
    ARENA_METRICS: ARENA_METRICS,
    DEFAULT_STAGE_QUESTIONS: DEFAULT_STAGE_QUESTIONS,
    SCORED_MODES: SCORED_MODES,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    ESCALATION_TIERS: ESCALATION_TIERS,
    PIANO_STAGE_KEYS: PIANO_STAGE_KEYS,
    MIX_ROTATION: MIX_ROTATION,
    MODE_CONFIG: MODE_CONFIG,
    TOPIC_META: TOPIC_META,
    LEVEL_META: LEVEL_META,
    PIANO_QUESTIONS: PIANO_QUESTIONS,
    QUESTION_BANK: QUESTION_BANK,
    MIXED_TOPIC_ORDER: MIXED_TOPIC_ORDER,
    bankForMixedQuestion: bankForMixedQuestion,
    CROWN_CHALLENGES: CROWN_CHALLENGES,
    hashSeed: hashSeed,
    createSeededRng: createSeededRng,
    shuffleWithRng: shuffleWithRng,
    shortestAngleDiff: shortestAngleDiff,
    labelToFreq: labelToFreq,
    sanitizeQuizText: sanitizeQuizText,
    normalizePianoKeyId: normalizePianoKeyId,
    staffStepToVexKey: staffStepToVexKey,
    normalizeWorldSettings: normalizeWorldSettings,
    normalizeWorldQuiz: normalizeWorldQuiz,
    buildMixPresetStages: buildMixPresetStages,
    resolveStagesForModeState: resolveStagesForModeState,
    getStageQuestionOrder: getStageQuestionOrder,
    getStageQuestionCount: getStageQuestionCount,
    computeSpawnSlot: computeSpawnSlot,
    computeTurntableState: computeTurntableState,
    computeEscalation: computeEscalation,
    generateBotRoster: generateBotRoster,
    desiredBotCount: desiredBotCount,
    applySyncedSelfScore: applySyncedSelfScore,
    computeSyncedRound: computeSyncedRound,
    generateRoundChallenge: generateRoundChallenge,
    resolveSnapshotChallenge: resolveSnapshotChallenge,
    resolveSyncedChallenge: resolveSyncedChallenge,
    checkSweeperCollision: checkSweeperCollision,
    tilesPitIsOpen: tilesPitIsOpen,
    resolveSurfaceHeight: resolveSurfaceHeight,
    shouldJumpTilePit: shouldJumpTilePit,
    tilePitJumpImpulse: tilePitJumpImpulse,
    pullOntoWaitingDeck: pullOntoWaitingDeck
  };
});
