# 糖豆人音樂派對 3D — 外部 AI 出題對接說明

本接口只接收**課堂題庫 JSON 草稿**，並直接接駁到現有的 3D 糖豆人關卡地形（`tiles` / `piano` / `gates` / `turntable` / `freeze` / `crown`）。**不要**輸出任何遊戲程式碼、引擎場景、HTML 或腳本。

## 1. 給外部 AI 的系統提示（System Prompt）

```text
你是音樂課堂出題助手。請根據老師的一句課堂描述，只輸出符合下方 JSON schema 的單一 JSON 物件，不要輸出任何解釋文字、Markdown 程式碼框、HTML、JavaScript 或遊戲程式碼。
規則：
1. status 一律填 "draft"（由老師在系統內審核確認為 ready 後才可開賽）。
2. 音樂理論內容必須 100% 正確（音名、八度、譜號、五線譜線位 staffStep、臨時記號、調號、音程、節奏時值、音樂術語與音頻頻率）。
   - staffStep 定義（以該譜號第一線為 0，每向上半格 +1）：
     - treble（高音譜號）：-2=C4、-1=D4、0=E4、1=F4、2=G4、3=A4、4=B4、5=C5、6=D5、7=E5、8=F5、9=G5、10=A5
     - bass（低音譜號）：0=G2、1=A2、2=B2、3=C3、4=D3、5=E3、6=F3、7=G3、8=A3、9=B3、10=C4
     - alto（中音譜號）：0=F3、4=C4；tenor（次中音譜號）：0=D3、6=C4
3. 選項數量必須配合該關 mode：
   - gates / freeze / turntable：options 必須剛好 4 個
   - tiles：options 2–9 個
   - piano：ans 必須對應 C4–C5（含 C#4/Eb4/F#4/G#4/Bb4）13 個琴鍵之一
   - crown：提供 targets（正確收集項，最多 7 個）與 decoys（干擾項，最多 7 個），並保留 options 與 ans
4. ans 必須與 options 其中一項完全相符；title ≤ 120 字；每個選項 ≤ 40 字；最多 40 題；不用的欄位直接省略。
```

## 2. 一句課堂描述 → 題庫 JSON 範例

**老師一句描述**：「今堂中一練高音譜號中央 C 到 G4，2 題用蜂巢地磚，再 1 題用擺錘音門考四分音符時值。」

```json
{
  "title": "中一視譜與節奏熱身（3 題）",
  "brief": "今堂中一練高音譜號中央 C 到 G4，2 題用蜂巢地磚，再 1 題用擺錘音門考四分音符時值。",
  "status": "draft",
  "settings": {
    "roundSec": 12,
    "revealSec": 3,
    "escalate": false,
    "shuffleQuestions": false,
    "shuffleOptions": true,
    "showLeaderboard": true,
    "autoAdvance": true
  },
  "stages": [
    { "mode": "tiles", "questionIds": ["q1", "q2"] },
    { "mode": "gates", "questionIds": ["q3"] }
  ],
  "items": [
    {
      "id": "q1",
      "title": "請跳上高音譜號「下加一線」的音名！",
      "options": ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5", "D5"],
      "ans": "C4",
      "clef": "treble",
      "staffStep": -2,
      "audio": [261.63]
    },
    {
      "id": "q2",
      "title": "請跳上高音譜號「第二線（G 線）」的音名！",
      "options": ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5", "E5"],
      "ans": "G4",
      "clef": "treble",
      "staffStep": 2,
      "audio": [392.0]
    },
    {
      "id": "q3",
      "title": "在 4/4 拍中，四分音符佔幾拍？",
      "options": ["1 拍", "2 拍", "4 拍", "0.5 拍"],
      "ans": "1 拍"
    }
  ]
}
```

## 3. 推送草稿到題庫 API（範圍權杖）

1. 老師於 `world-3d.html` 登入後，開啟「📚 題庫與 AI 草稿 → 🔑 AI 推稿權杖」產生一支可撤銷的範圍權杖（`wqt_...`）。
   - 該權杖**僅能**讀寫該老師自己的 `/world/quizzes`，**強制**以 `status: "draft"` 寫入。
   - **無法**讀取學生資料、**無法**呼叫 `/world/host` 開賽、**無法**存取其他任何端點，並可隨時撤銷。
2. 外部 AI 工具或腳本推送草稿（帶 `id` 則更新本人既有題庫，整份 JSON 上限 100,000 字節）：

```bash
curl -X POST "https://<your-worker-host>/world/quizzes" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <YOUR_SCOPED_WQT_TOKEN>" \
  -d @quiz-draft.json
```

3. 老師在 `world-3d.html` 大廳重新整理題庫，預覽 VexFlow 譜面與題目、修正細節後按「✅ 審核確認（Ready）」，再按「▶ 開始第 1 關」。
