# Split Chess (offline PWA)

Play Stockfish 19 (WebAssembly, single-threaded, runs in a Web Worker) on your phone, fully offline.
No build step, no CDN. Everything is in this folder.

## Folder structure
```
chess-pwa/
├─ index.html          page + start screen + game screen
├─ style.css           themes and layout
├─ app.js              game logic, UI, drag/tap input, UCI engine bridge
├─ sw.js               service worker (offline cache)
├─ manifest.json       makes it installable
├─ icons/              icon-192.png, icon-512.png
├─ lib/chess.js        chess.js (rules engine, BSD licence)
└─ stockfish/
   ├─ stockfish-19-lite-single.js     Stockfish glue (Web Worker script)
   ├─ stockfish-19-lite-single.wasm   Stockfish engine (~1.7 MB)
   └─ LICENSE-GPL3.txt
```
The Stockfish and chess.js files are **already included**. If you ever need to refresh them:
`npm i stockfish chess.js`, then copy `node_modules/stockfish/bin/stockfish-19-lite-single.js` and `.wasm`
into `stockfish/`, and `node_modules/chess.js/dist/esm/chess.js` into `lib/`. Keep the `.js` and `.wasm`
names identical (the `.js` loads the `.wasm` sitting next to it).
This is the "lite, single-threaded" build: it needs no special server headers, so it works on GitHub Pages.
It is still far stronger than any human.

## 1. Upload to GitHub
1. Create a free account at github.com.
2. Click **+ → New repository**. Name it e.g. `chess`. Choose **Public**. Click **Create repository**.
3. On the new repo page click **uploading an existing file**.
4. Unzip this project on your computer, open the `chess-pwa` folder, select **everything inside it**
   (index.html, app.js, … and the `icons`, `lib`, `stockfish` folders) and drag it into the browser.
   Make sure the folders are uploaded too (drag the folders, not just files). The `.wasm` file (1.7 MB) is fine.
5. Click **Commit changes**. `index.html` must be at the top level of the repo, not inside a subfolder.

## 2. Enable GitHub Pages
1. In the repo: **Settings → Pages**.
2. Under **Build and deployment → Source** choose **Deploy from a branch**.
3. Branch: **main**, folder: **/ (root)**. Click **Save**.
4. Wait 1–2 minutes. The page shows your address: `https://YOUR-USERNAME.github.io/chess/`.

## 3. Open it on your phone
Type that address in Chrome (Android) or Safari (iPhone). Load it **once while online** so it can cache itself.

## 4. Install as an app
- **Android / Chrome:** menu ⋮ → **Install app** (or **Add to Home screen**).
- **iPhone / Safari:** Share button → **Add to Home Screen**.

## 5. Test offline
1. Open the app once online and start a game (this makes sure everything is cached).
2. Turn on **airplane mode**.
3. Close the app fully and open it again from the home-screen icon. It should load and the bot should move.

## Updating later
After changing any file, edit `VERSION` in `sw.js` (e.g. `split-chess-v2`) so phones download the new files.

## Modes
- **Normal:** you pick White, Black or Random and keep that colour.
- **Split:** you play White's 1st move. After it, the bot plays every White move and you play Black.
  The board flips to Black's side and a banner says "Bot now plays White, you play Black".
  Undo back to the start returns you to White for move 1.

## Testing checklist
**Normal mode**
- [ ] Start as White: you move first; the bot replies within the chosen time.
- [ ] Start as Black: the board is flipped and the bot makes the first move.
- [ ] Random picks a colour; the board orientation matches.
- [ ] Tap a piece: legal dots show; tap a target to move. Dragging also works.
- [ ] Castling, en passant, and promotion (popup with Q/R/B/N) all work.
- [ ] Last-move highlight and red check highlight appear. Captured pieces update; move list shows SAN.
- [ ] Undo removes your move and the bot's move. Resign ends the game. New returns to the start screen.
- [ ] Checkmate, stalemate, insufficient material show a result popup.
- [ ] Refresh the page mid-game: the game resumes.

**Split mode**
- [ ] Start Split: board shows White at the bottom; colour choice is hidden.
- [ ] Make one White move (e.g. e4). The banner "Bot now plays White, you play Black" appears and the board flips.
- [ ] The bot then plays White's 2nd move automatically. You cannot move White pieces.
- [ ] Every following turn: bot = White, you = Black (strips show "Stockfish (White)" / "You (Black)").
- [ ] Manual Flip button works in both directions.
- [ ] Undo after a few moves returns to your Black turn; undo all the way returns to move 1 as White (board unflipped).
- [ ] Refresh mid-game in Split mode: still bot = White, you = Black.

**Settings**
- [ ] Strength "Skill 0" plays visibly weaker than "Maximum". Speed options change think time.
- [ ] Hint button and eval bar appear only when enabled on the start screen.
- [ ] Dark/light toggle and sound toggle work. Airplane-mode test passes.

## Notes
- Strength is set with Stockfish "Skill Level" (0–20, Max = 20). Hints always use full strength.
- Stockfish is GPLv3; its licence file is included in `stockfish/`.
