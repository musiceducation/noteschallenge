# World 3D — Google Flow 音訊資產清單

將 Google Flow 匯出嘅 `.mp3`（或 `.wav`）檔名按以下清單放入本資料夾（`audio/world-3d/`），並同步複製一份到 `www/audio/world-3d/`，`world-3d.html` 就會自動載入並播放（缺檔會自動 fallback 至內建 Web Audio 合成音，播聽力題時 BGM 會自動壓低音量）。

---

## 1. 背景音樂（BGM — 無縫循環）

| 檔名 | 用途 | Google Flow Prompt（可直接貼上） |
|---|---|---|
| `bgm-lobby.mp3` | 課堂大廳等候配樂 | `Upbeat playful Nintendo-style party game lobby music, cheerful marimba, bouncy upright bass, light shaker groove, 108 BPM, sunny cartoon arcade vibe, seamless loop, instrumental only, no vocals` |
| `bgm-party.mp3` | 派對關卡遊戲配樂 | `Energetic Fall Guys style 3D party obstacle course music, bright marimba and brass stabs, funky synth bass, crisp drums, joyful chaotic game show energy, 120 BPM, seamless loop, instrumental only, no vocals` |

---

## 2. 遊戲音效（SFX — 短促乾脆，建議 0.2s–1.2s）

| 檔名 | 觸發時機 | Google Flow Prompt（可直接貼上） |
|---|---|---|
| `sfx-jump.mp3` | 角色跳躍 | `Short cute cartoon character jump sound effect, bouncy upward pitch pop, clean arcade UI foley, 0.2 seconds, no background music` |
| `sfx-dive.mp3` | 空中飛撲 | `Snappy cartoon air dive whoosh sound effect, playful rubbery swoop, bright arcade game foley, 0.25 seconds, dry, no music` |
| `sfx-boop.mp3` | 撞到同學／互動 | `Cute rubbery cartoon bonk and boop sound effect, soft bouncy squeak pop, Fall Guys style playful collision, 0.25 seconds, no music` |
| `sfx-bounce.mp3` | 踩到彈跳鼓墊 | `Punchy cartoon trampoline drum bounce sound effect, deep resonant boing with bright marimba pop, arcade game foley, 0.35 seconds, no music` |
| `sfx-boost.mp3` | 踩到加速帶 | `Exciting arcade speed boost turbo sound effect, fast rising sparkly synth whoosh, upbeat game foley, 0.45 seconds, no music` |
| `sfx-tick.mp3` | 最後倒數滴答 | `Crisp wooden marimba countdown clock tick sound effect, clean studio game show timer click, 0.1 seconds, dry, no music` |
| `sfx-ok.mp3` | 答對題目 | `Bright cheerful game show correct answer chime, sparkling major chord bell and marimba ding, rewarding arcade SFX, 0.6 seconds, no music` |
| `sfx-fanfare.mp3` | 過關／奪冠號角 | `Short celebratory party game victory fanfare, bright brass and glockenspiel arpeggio, triumphant game show win jingle, 1.5 seconds, no vocals` |
| `sfx-fail.mp3` | 跌落場外／答錯 | `Playful cartoon fail slip and soft descending trombone boing sound effect, lighthearted party game mistake, 0.5 seconds, no music` |

---

## 放入後同步到 App (`www/`)

```sh
mkdir -p www/audio/world-3d
cp audio/world-3d/*.mp3 www/audio/world-3d/ 2>/dev/null || true
cp audio/world-3d/*.wav www/audio/world-3d/ 2>/dev/null || true
```
