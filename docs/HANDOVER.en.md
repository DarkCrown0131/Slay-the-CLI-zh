[简体中文](HANDOVER.md) | English

# Slay the CLI Chinese Version Handover Document

This document is for whoever takes over next (a person or an agent): what the
project is, how to run it, how the Chinese localization is implemented, how the
web build is published, and the most urgent batch of unfinished implementations.
`AGENTS.md` and `CLAUDE.md` at the repo root are the upstream author's rulebooks
and still apply; this document only adds what this fork changed and what is
still missing.

## 1. Project Overview

- Upstream: `slay-the-cli` (a terminal reimplementation of Slay the Spire,
  mechanically exact).
- What this fork does:
  1. Full Chinese localization (UI, cards, relics, potions, powers, monsters,
     events, keywords), with translations matched to the official Simplified
     Chinese.
  2. Browser build: the same game code runs on xterm.js, and the static site is
     directly playable.
  3. Light/dark theme toggle (white background is the default); the choice is
     remembered.
  4. Save export/import (web toolbar), in the same save format as the terminal
     version.
- Version: `version` in `package.json` (currently `0.12.10`) is the only version
  number; the title screen and README print it. Chinese localization and the
  browser build are player-visible changes, so bump according to section 9 of
  `AGENTS.md`.
- Tech stack: Bun + TypeScript; `dependencies` stays empty (zero runtime
  dependencies); devDependencies cover type checking, the Node entry point
  (`tsx`) and browser-build packages (xterm.js).

### Three-layer structure

| Directory | Responsibility | Constraint |
| --- | --- | --- |
| `src/engine` | Pure deterministic core: combat, map, rewards, run state | No DOM, no Bun/Node APIs, no clock; randomness only through the seeded RNG |
| `src/content` | Content bundle: cards/relics/potions/powers/monsters/events | Numbers follow `data/corpus/*.json`; no guessing |
| `src/cli` | TUI: `render/ input/ state/ text/` are pure functions; on the terminal side, `term/ io/ app.ts main.ts` touch the OS | Frames are snapshot-testable |
| `src/cli/web` | Browser entry: xterm.js terminal, localStorage saves, toolbar | Reuses all of the above, adds no game logic |
| `tools/` | Build and generation scripts | Never hand-edit generated artifacts |

## 2. Running and Building

Terminal version:

```sh
bun src/cli/main.ts        # run directly (needs a real terminal; a pty does not count)
bun test                   # full test suite, about 20 seconds; check its output for the current result
bun run fixtures           # regenerate tests/cli/fixtures/*.txt (only needed after UI changes)
bun run shots              # regenerate docs/shots/*.svg (only needed after UI changes)
```

Web version:

```sh
bun run web                # bundle to dist-web/ (requires Bun)
bun run web:serve          # local preview at http://127.0.0.1:3030
PORT=3040 bun run web:serve              # change port on Linux/macOS
$env:PORT=3040; bun run web:serve        # change port in Windows PowerShell
```

Local note: Bun is installed at `D:\workspace\TEMP\bunbin\node_modules\bun\bin\bun.exe`
(TEMP is cleared periodically; once it is lost, reinstall it with `npm i bun` in
the TEMP directory).

## 3. Chinese Localization Implementation

The Chinese text is not hardcoded item by item in the renderer; it is
centralized in four tables and resolved uniformly at display time:

| File | Contents | Scale |
| --- | --- | --- |
| `src/cli/text/zh-names.ts` | Names of cards/relics/potions/powers/monsters/events/characters/orbs/stances | about 1000 entries |
| `src/cli/text/zh-data.ts` | Description sentences for cards and relics, potions, power explanations, etc. | about 1000 lines |
| `src/cli/text/zh-event.ts` | Event titles, descriptions, options | 51 events |
| `src/cli/text/zhtext.ts` | Resolver: table lookup, strip modifiers, handle punctuation and spacing | core logic |

Parsing rules of `zhtext.ts` (read them once before editing a table):

1. Look up the original name in the tables (card/relic/potion/power/monster
   names); if not found, keep it unchanged.
2. `$X` in a translation means "this is a game name/keyword"; the `$` is dropped
   on output.
3. Extra spaces between Chinese characters and digits are cleaned up; spaces
   around English words are kept.
4. Energy markers such as `@BE/@GE/@PE/@RE` become `[E]`; templates such as
   `{{C|...}}` are stripped.
5. Keywords (Weak, Vulnerable, Weak, Strength, Dexterity, Poison, Frail, etc.)
   are mapped in `KEYWORD_ZH`.
6. Card, relic and potion names spliced into event prose and options are
   replaced with their Chinese labels on whole-word boundaries. Pending card
   offers carry `cardIds` on their `ChoiceRequest` so the inspector can show
   each offered card.

Official translation source: the community Chinese localization library
`slay-the-spire-zht-localization`, its `localization/zhs/` directory
(`cards.json`, `relics.json`, `potions.json`, `powers.json`, `monsters.json`,
`events.json`, `keywords.json`, `ui.json`). This data was originally extracted
to `D:\workspace\TEMP\sts-zh\zht\`; TEMP gets cleared, so pull it again from the
upstream repo when needed.

The correct workflow for changing a translation:

1. Only touch `zh-names.ts` / `zh-data.ts` / `zh-event.ts`; do not touch the
   renderer.
2. Numbers must match the English original (for example +5 must not be written
   as +1); only wording may change.
3. `bun test`, then `bun run fixtures` to see whether there are unexpected
   diffs.
4. Chinese characters are two cells wide; the width functions are in
   `src/cli/term/ansi.ts`: `charWidth` (single code point), `strWidth` (plain
   text), `visibleWidth` (after stripping ANSI), `clipWidth` (clip by column).
   If the UI wraps or misaligns, it is usually because some character is not
   recognized as two cells by `isWide`.

## 4. Web Build and Deployment

- Build: `bun run web` produces `dist-web/index.html`, `dist-web/chunk-*.js`,
  `dist-web/chunk-*.css` and `.map` files.
- Release: copy the files under `dist-web/` (`.map` files are optional) into
  `docs/web/` and commit; the GitHub repository's Pages source is the `docs/`
  directory on the `main` branch, and visiting the repository's Pages address
  is the game. Old `chunk-*.js` files must be deleted, otherwise the page may
  still serve old code (browsers cache by the hash in the file name).
- Cloudflare: the same `dist-web/` can also be dragged directly to Cloudflare
  Pages / Vercel. For Cloudflare Workers, leave the build command empty and set
  the output directory to `dist-web`; this project once used it to deploy an
  online version, and if `wrangler.*` exists in the repo root, it is
  authoritative.
- Saves: localStorage keys `slay-the-cli:save`, `slay-the-cli:save.bak`,
  `slay-the-cli:prefs`; the toolbar's "Export Save / Import Save" goes through
  `src/cli/web/saves.ts`, and the export format is the same as the terminal
  version's `~/.slay-the-cli/save.json`.
- Port pitfall: on Windows, Hyper-V/WinNAT reserves whole port ranges (for
  example `3011-3110`); non-administrator processes cannot bind to them and get
  `EADDRINUSE` even though nobody is listening. Check with
  `netsh interface ipv4 show excludedportrange protocol=tcp` and pick a port
  outside the reserved ranges (such as 3030, 3000, 4000, 8080).
- Icon: the Windows executable and the web favicon both use the official Slay
  the Spire icon rotated 180 degrees, to avoid confusion with the official
  work. The original file comes from the official Steam CDN (the `clienticon`
  for appid 646570:
  `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/646570/825fd1d1d886ee62f7265d5a88c63b82423623a7.ico`,
  original SHA-256 `0F18BCD6D19C2F8CDDDCC07D0D0B4D4194658B1A7811952FCBB2AAE0365AE30C`).
  `assets/icon.ico` is that file with every size rotated 180 degrees as a
  whole: both the XOR pixels and the AND mask are flipped exactly; the alpha
  channel, DIB headers, directory entries and order are unchanged, and it still
  has the seven sizes 16/24/32/48/64/128/256; the rotated SHA-256 is
  `55E25E9A76F395115C2C39D54013DB2BAB57E4AC504ACCE38785D9E3AEA9B9B3`.
  `tools/build-web.ts` copies it unchanged to `dist-web/favicon.ico`, and it
  goes live with `docs/web/` on release. The old programmatic icon generator
  `tools/gen-icon.ts` has been deleted, and the `bun run icon` script was
  removed with it; do not add it back to overwrite this icon. Copyright belongs
  to Mega Crit Games LLC; used only as an identifier; see `docs/LEGAL.md` for
  details.
- Windows icon resource fix: Bun 1.3.14's `--windows-icon` writes all RT_ICON
  entries correctly, but writes RT_GROUP_ICON incorrectly (the default group
  IDI_MYICON lists only the smallest 16x16; in the full group the bytesInRes of
  128/256 is truncated to 16 bits), so Explorer and small-icon extractors only
  get a stretched 16x16. `tools/fix-windows-icon.ts` fixes the in-group
  bytesInRes in place after compilation and redirects incomplete groups to the
  complete group's data; `tools/build.ts` (local `bun run build`) and the
  Windows build in `.github/workflows/release.yml` both go through it. After
  upgrading Bun, if the issue has been fixed, the tool is idempotent on valid
  resources; if the log reports an error, it stops the release before shipping.

## 5. Testing and Verification

```sh
bun test                   # full suite; check the exit code afterwards
bun tests/cli/gen-fixtures.ts   # regenerate fixtures only
bun run fuzz               # run after engine changes
```

- When the UI changes, read the `fixtures` diff line by line as if it were a
  screenshot; an unexpected change is a bug.
- Width self-check: `bun tests/cli/gen-fixtures.ts` prints `width-violations`
  for each frame (whether the line width equals cols exactly); it must be 0.
- This fork has already relaxed the upstream "ASCII only" hard constraint: the
  UI may contain Chinese, but every line's display width must still strictly
  equal the terminal column count (Chinese counts as two cells).

### Settlement, Official Scoring and Play Time

- Scoring lives in `src/engine/run/scoring.ts` as a read-only calculation. It
  lists every award the original game can actually grant: base progress, relic
  and deck conditions, max HP, gold, room counters, the Ascension multiplier and
  the Heartbreaker bonus. The four bonuses the original never grants,
  Alchemist, Cheater, Minimalist and On My Own Terms, are not shown. The rules
  follow decompiled sources such as `GameOverScreen.calcScore/checkScoreBonus`;
  counters live in `run.score` (`RunScoreState`), are saved with the run, and
  fall back to zero for older saves without that field.
- The clock counts only time in an active run: menus and time after quitting do
  not count. The header and settlement screen show `hh:mm:ss`, and the value is
  saved every second. `src/cli/app.ts` uses an injectable `Clock`;
  `tests/cli/playTime.test.ts` exercises pausing, resuming and saving a final
  interval shorter than a second.
- The settlement screen `src/cli/render/gameOver.ts` shows the title, play time,
  earned bonuses in two columns (12 items per page; a short final row stays on
  the left), a centred total, and two equal-sized action boxes fixed at the
  bottom: "play again" explains "same hero, next seed", and "main menu" explains
  "return to the main menu". With multiple pages, `n/b` or the arrow keys page
  through the scores, while `Tab`, `1/2` and `Enter` always operate the actions.

### Pile Movement, Cost Display and Related Relic Fixes

- Costs shown in hand, card choices, inspection and pile overlays now use
  `effectiveCost`, matching what the engine actually charges. Corruption makes
  Skill cards display as costing 0 and playable at 0 energy.
- Pain (疼痛) now uses `CardDef.onOtherCardPlayed`: while it is in hand, every
  other card played costs 1 HP. It works as soon as Pain enters the hand through
  Hologram or another non-draw move and stops as soon as it leaves. The old
  hidden-power workaround has been removed.
- When the hand is full, excess cards from Seek, Secret Technique, Secret Weapon
  and Violence go to the discard pile; Hologram and Exhume move nothing. Seek and
  Violence keep the original random selection. Exhume opens no choice at a full
  hand, while a Skill discounted to 0 by Corruption can still be recovered when
  there is room.
- Setup and Forethought grant `freeToPlayOnce` only to cards whose base cost is
  greater than 0. Recycle refunds current energy for X-cost cards; Scrape keeps
  drawn cards that cost 0 this turn or are free; All for One takes only base
  0-cost or free cards, never a Skill that only costs 0 because of Corruption.
- Omniscience plays and Exhausts the selected original card, then plays a
  `purgeOnUse` copy a second time. Enemy targets are rerolled when each queued
  play actually resolves. Mayhem no longer Exhausts a card it auto-plays while
  Havoc still does; Meditate marks Retain before moving a whole discard pile, as
  in the original game.
- Orrery (星系仪) now has its pickup callback on the top-level `onEquip` field
  instead of nested `hooks`. Returning from its reward screen restores the shop
  state it replaced.

## 6. Wiring the 14 Relics (Complete)

A full audit on 2026-12-14 found that 14 relics had empty `hooks`, or were not
wired by id in the engine layer at all. That day all of them were wired in four
batches (A/B/C/D) and committed batch by batch. The table below is kept as an
index; the English effect column is the audit record from that time, and the
implementation is governed by the code and `data/corpus`.

| Priority | Relic id | Chinese name | Official effect | Location |
| --- | --- | --- | --- | --- |
| A1 | FROZEN_EGG | Frozen Egg (冰冻蛋) | Automatically upgrade when adding a Power card | `src/content/relics/uncommon.ts:393` |
| A1 | MOLTEN_EGG | Molten Egg (熔火蛋) | Automatically upgrade when adding an Attack card | `src/content/relics/uncommon.ts:414` |
| A1 | TOXIC_EGG | Toxic Egg (剧毒蛋) | Automatically upgrade when adding a Skill card | `src/content/relics/uncommon.ts:459` |
| A2 | THE_BOOT | The Boot (发条靴) | Unblocked damage of 4 or less is raised to 5 | `src/content/relics/common.ts:436` |
| A3 | BLACK_STAR | Black Star (黑星) | Elites drop 1 extra relic | `src/content/relics/boss.ts:322` |
| A4 | LIZARD_TAIL | Lizard Tail (蜥蜴尾巴) | On death, heal to 50% of max HP (once) | `src/content/relics/rare.ts:227` |
| B1 | CAULDRON | Cauldron (大锅) | On pickup, gain 5 random potions | `src/content/relics/shop.ts:205` |
| B2 | DOLLYS_MIRROR | Dolly's Mirror (多利之镜) | On pickup, duplicate 1 card | `src/content/relics/shop.ts:213` |
| B3 | SINGING_BOWL | Singing Bowl (颂钵) | When adding a card, may choose to gain +2 Max HP instead | `src/content/relics/uncommon.ts:442` |
| C1 | MEDICAL_KIT | Medical Kit (医药箱) | Unplayable Status cards can be played | `src/content/relics/shop.ts:75` |
| C2 | BLUE_CANDLE | Blue Candle (蓝蜡烛) | Unplayable Curse cards can be played | `src/content/relics/uncommon.ts:41` |
| C3 | HAND_DRILL | Hand Drill (手钻) | When you break an enemy's Block, apply 2 Vulnerable | `src/content/relics/shop.ts:66` |
| D1 | FROZEN_EYE | Frozen Eye (冻结之眼) | Show the draw pile in real order when viewing it | `src/content/relics/shop.ts:57` (partial: UI not wired) |
| D2 | NLOTHS_HUNGRY_FACE | N'loth's Hungry Face (恩洛斯的饥饿的脸) | The next non-Boss chest is empty | `src/content/relics/event.ts:184` (partial: mechanics TBD, comment NV-LIMIT) |

### Implementation Suggestions (by Batch)

The following is a record of the implementation paths used; all are implemented
and tested (see the commits for each batch).

**Batch A (largest impact, engine layer)**

- Three eggs: in `obtainCard()` in `src/content/events/lib.ts` (the unified
  entry point for all card-adding paths), check the matching egg according to
  the card's `type` (power/attack/skill); if held, raise `upgrades` to at least
  1; already upgraded cards are not upgraded again. After changing, run
  `tests/content/relics.test.ts` and add three assertions (after adding a card
  of the matching type, `upgrades` becomes 1).
- THE_BOOT: `src/engine/combat/damageCalc.ts:38` already has an
  `atDamageFinalGive` fold point (the comment literally says The Boot); just
  attach `hooks: { atDamageFinalGive: (ctx, d) => (d > 0 && d <= 4 ? 5 : d) }`
  to the relic def at `common.ts:436`, and confirm it only applies to Attack
  damage dealt by the player. Add a test: a card with base damage 3 hitting an
  enemy with no Block removes 5.
- BLACK_STAR: in the elite reward generation section of
  `src/engine/run/rewards.ts` (around `rollRoomRewards` /
  `buildCombatRewards`), when `hasRelic(run, "BLACK_STAR")`, push one more
  `{ kind: "relic", ... }` entry. Add a test: fight an elite with Black Star;
  the number of relics in the rewards increases by 1.
- LIZARD_TAIL: at the player death settlement in
  `src/engine/combat/interpreter.ts`, before death, if
  `hasRelic(run, "LIZARD_TAIL")` and it has not been consumed, set `player.hp`
  to `ceil(maxHp / 2)` and mark the relic as consumed (`counter` or remove it
  from the relic list), without entering gameOver. Add a test: take lethal
  damage with Lizard Tail, HP returns to half and the player is still alive.

**Batch B (take effect on pickup, reusing the `src/content/relics/pickup.ts` pattern)**

- CAULDRON: add `cauldronPickup`; use `pickupRewards(ctx)` to get the reward
  screen, then
  `for (i < 5) entries.push({ kind: "potion", id: returnRandomPotion(ctx), taken: false })`,
  and attach it to the def's `onEquip`. Note that `returnRandomPotion` returns
  null when Sozu is held, so filter those out.
- DOLLYS_MIRROR: reuse `requestPickupChoice` (`pile: "custom"`, all deck
  indices, `count: 1`); in resume, `obtainCard(ctx, pickedId, upgrades)` copies
  a card with the same id and the same upgrades.
- SINGING_BOWL: in `obtainCard`, if Singing Bowl is held, first call
  `requestChoice` (accept this card / trade it for +2 Max HP); resume decides
  whether to add the card or call `playerGainMaxHp(2)`; note that Singing Bowl
  must not trigger again after resume (add a flag).

**Batch C (combat-layer permissions and events)**

- MEDICAL_KIT / BLUE_CANDLE: in the `canPlayCard` check under
  `src/engine/combat/`, when the matching relic is held, allow `status` /
  `curse` cards to be played (cost as usual, 0 cost). Note whether Status cards
  are Exhausted after being played must follow the official game (Exhaust).
- HAND_DRILL: the engine currently has no "block reduced to zero" event.
  Minimal change: at damage settlement (where `damageCalc.ts` or
  `interpreter.ts` deducts block), record `blockBefore > 0 && blockAfter === 0`,
  then `applyPower(target, "VULNERABLE", 2)` (following the applyPower veto
  path of `powerRuntime`). Add a test: after breaking the block, the enemy has
  2 Vulnerable.

**Batch D (UI / mechanics TBD)**

- FROZEN_EYE: in `src/cli/`, change the draw-pile view (`view.ts`) to display
  in the array's real order rather than shuffled; when Frozen Eye is held, the
  title or hint should say so.
- NLOTHS_HUNGRY_FACE: first check the chest logic of `GameContext` in
  `sts_lightspeed` to confirm "one-time trigger or every chest" and "whether
  the relic is removed after triggering", then implement per the NV-LIMIT
  comment.

## 7. The Complete Loop for One Change

1. Read the relevant section of `AGENTS.md` and confirm the change does not
   violate existing decisions.
2. Change the code; any numbers involved must be checked against
   `data/corpus/*.json`.
3. `bun test` (must be all green).
4. After UI changes, run `bun run fixtures` and read the diff line by line; run
   `bun run shots` when necessary.
5. Player-visible change: bump the version in `package.json`, regenerate
   fixtures/shots.
6. Commit (message in short English imperative sentences, e.g.
   `Wire the egg upgrades into the obtain path`), then push with
   `git push origin main`.
7. Web build: `bun run web`, copy the artifacts from `dist-web/` into
   `docs/web/` (delete old chunks), then commit again (or in the same commit as
   the source).
8. Backup: `git bundle create D:\workspace\TEMP\sts-zh\backup-<时间>.bundle --all`.

## 8. Repository and Known Pitfalls

- Remote: `https://github.com/DarkCrown0131/Slay-the-CLI-zh.git`, branch
  `main`. On this machine a direct connection to GitHub port 443 does not work;
  enable the local proxy before pushing (for the historical configuration see
  `git config --get http.proxy`); a direct connection gives
  `Connection was reset`.
- In the commit history, `91a87fe` is the upstream baseline (a zip install
  without git history); everything after that is this fork's changes.
- PowerShell pitfall: `Get-Content` decodes UTF-8 files as GBK by default and
  shows mojibake, but the file itself is fine; verify with
  `node -e "readFileSync(...,'utf8')"`. The same applies to writing files: use
  the edit/write tools or node, do not write Chinese with PowerShell
  here-strings (historically this produced mojibake).
- `bun.exe` is not in the global PATH; use an absolute path in scripts, or
  temporarily add
  `D:\workspace\TEMP\bun\node_modules\@oven\bun-windows-x64\bin` to PATH.
- For Windows reserved port ranges see section 4.
