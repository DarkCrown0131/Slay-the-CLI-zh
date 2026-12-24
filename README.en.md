<p align="center">
  <img src="docs/shots/banner.svg" alt="Slay-the-CLI-zh - Slay the CLI, Chinese edition" width="100%">
</p>

<p align="center">
  <b>English</b>
  &nbsp;|&nbsp;
  <a href="README.md">简体中文</a>
</p>

<p align="center">
  <a href="https://darkcrown0131.github.io/Slay-the-CLI-zh/"><b>Play online</b></a>
  &nbsp;|&nbsp;
  <a href="https://github.com/DarkCrown0131/Slay-the-CLI-zh/releases/latest"><b>Download for terminal</b></a>
  &nbsp;|&nbsp;
  <a href="docs/CONTROLS.en.md">Controls</a>
  &nbsp;|&nbsp;
  <a href="docs/INSTALL.en.md">Installation</a>
  &nbsp;|&nbsp;
  <a href="docs/CONTRIBUTING.en.md">Contributing</a>
</p>

<p align="center">
  <a href="https://darkcrown0131.github.io/Slay-the-CLI-zh/"><img alt="Play online" src="https://img.shields.io/badge/play%20online-GitHub%20Pages-d9a441?style=flat-square&labelColor=12121b"></a>
  <img alt="version" src="https://img.shields.io/github/package-json/v/DarkCrown0131/Slay-the-CLI-zh?style=flat-square&label=version&labelColor=12121b&color=e06a7a">
  <img alt="TypeScript, strict" src="https://img.shields.io/badge/TypeScript-strict-9fb8e8?style=flat-square&logo=typescript&logoColor=9fb8e8&labelColor=12121b">
  <img alt="zero runtime dependencies" src="https://img.shields.io/badge/runtime%20deps-0-ff8c3a?style=flat-square&labelColor=12121b">
  <img alt="ascension 0 to 20" src="https://img.shields.io/badge/ascension-0--20-ff8c3a?style=flat-square&labelColor=12121b">
</p>

<p align="center">
  <img alt="370 cards" src="https://img.shields.io/badge/cards-370-e06a7a?style=flat-square&labelColor=12121b">
  <img alt="181 relics" src="https://img.shields.io/badge/relics-181-ffd75e?style=flat-square&labelColor=12121b">
  <img alt="42 potions" src="https://img.shields.io/badge/potions-42-6fce87?style=flat-square&labelColor=12121b">
  <img alt="65 monsters" src="https://img.shields.io/badge/monsters-65-b98ad6?style=flat-square&labelColor=12121b">
  <img alt="51 events" src="https://img.shields.io/badge/events-51-9fb8e8?style=flat-square&labelColor=12121b">
</p>

**Slay-the-CLI-zh** (Slay the CLI, Chinese edition) is a Chinese-localized fork of
[slay-the-cli](https://github.com/anthonykrivonos/slay-the-cli), a terminal
reimplementation of Slay the Spire (V2.3.4). It moves the whole Spire into the
command line: four characters, 370 cards, 181 relics, 42 potions, 65 enemies,
51 events, Ascension 0 to 20, four Acts and the Corrupt Heart. Mechanics and
numbers follow the original game, and the data comes from an audited corpus
rather than memory. It is pure TypeScript with zero runtime dependencies and
randomness that comes only from the seed. The interface is drawn in a terminal
with monospace fonts and ANSI color, and it also opens directly in a browser.

## What is different in this edition

- **A complete Simplified Chinese interface.** Menus, cards, relics, potions,
  powers, enemies, events and keywords all use the official Simplified Chinese
  names. Translations live in lookup tables under `src/cli/text/` and go
  through one parser, instead of being scattered across the renderer.
- **A browser edition that plays on open.** The same engine, renderer and input
  code runs on xterm.js; only the terminal port is replaced by a web port.
  The default theme is light, which is easier on the eyes for long sessions,
  and settings can switch back to dark at any time and remember the choice.
- **Terminal and web editions share one source.** Both share all game logic.
  Browser saves live in localStorage, and the toolbar exports and imports them
  in the same format as `save.json` on the terminal.
- **Download-and-play terminal binaries.** Windows, Linux and macOS all have
  single-file builds with the Bun runtime bundled. Nothing else needs to be
  installed, and they play offline.
- **Status at a glance.** In combat, press `s` to page through your own status
  effects and those of every enemy, with stack counts and the real numbers after
  relic modifiers. Inspecting any card, relic or potion explains its keywords
  in place.
- **A compendium from the main menu.** Press `t` on the main menu to browse
  every card, relic, potion and status effect by category. On a detail page,
  the arrow keys move between neighbouring entries in the same category and
  wrap at both ends. Upgradable cards show the base and upgraded versions side
  by side, and effect descriptions use the relic-free baseline with variables
  such as `X` left in place.
- **Settlement and play time.** The header shows how long the current run has
  lasted. The game-over screen lists every earned score bonus and the total;
  when the list needs more room it pages, while "play again" and "main menu"
  stay fixed at the bottom.

## Getting started

### Online edition (no installation)

Open the **[Slay the CLI online edition](https://darkcrown0131.github.io/Slay-the-CLI-zh/)**.
A desktop browser and keyboard are recommended. The toolbar at the top of the
page offers Export save, Import save, Download for terminal and a feedback
link. The web edition is published directly from the static build in this
repository under
`docs/web/`; you can also deploy that same build yourself. See
[the web edition guide](docs/WEB.en.md) for details.

### Terminal edition (download and play)

Download the latest build from
[Releases](https://github.com/DarkCrown0131/Slay-the-CLI-zh/releases/latest):

| Platform | File | How to run |
| --- | --- | --- |
| Windows x64 | `slay-the-cli-windows-x64.zip` | Unpack it and run the `.exe` inside in Windows Terminal. It is unsigned, so SmartScreen may warn you |
| Linux x64 / arm64 | `slay-the-cli-linux-x64.gz` / `slay-the-cli-linux-arm64.gz` | `gunzip`, then `chmod +x`, then run it |
| macOS x64 / arm64 | `slay-the-cli-darwin-x64.gz` / `slay-the-cli-darwin-arm64.gz` | Same as above; for a quarantined download first run `xattr -d com.apple.quarantine <unpacked file>` |

On Linux and macOS you can also install it to
`~/.slay-the-cli/app/dist/slay` with a one-line script:

```sh
curl -fsSL https://raw.githubusercontent.com/DarkCrown0131/Slay-the-CLI-zh/main/install.sh | sh
```

The terminal edition needs a real interactive terminal, at least 80x24. On
Windows use Windows Terminal or PowerShell 7. The single-file binaries run
offline; to upgrade, rerun the installer or download the new release.
`slay --update` only applies to an installation checked out from git.

### Run from source

```sh
git clone https://github.com/DarkCrown0131/Slay-the-CLI-zh.git
cd Slay-the-CLI-zh
bun install
bun src/cli/main.ts
```

You need [Bun](https://bun.sh) or Node 18+. Without Bun, use `npm install` and
`npm start`; pnpm and yarn also work. The project has no runtime dependencies.
Do not run `node src/cli/main.ts` directly: Node cannot resolve this set of
extensionless TypeScript imports, so use `npm start` instead.

For more, see the **[installation guide](docs/INSTALL.en.md)**: each package
manager, adding `slay` to `PATH`, command-line flags and environment variables,
the background update check, and troubleshooting.

## Controls at a glance

| Key | Action |
| --- | --- |
| `1`-`0` | Pick the numbered card, reward, shop item or path |
| `Enter` / `Esc` | Activate the highlighted item / clear the cursor or go back one layer |
| Arrow keys, `Tab` / `Shift-Tab` | Move the cursor |
| `e` | End turn |
| `i` | Inspect the card, relic or potion under the cursor; `j` / `k` step through, `Enter` uses it directly |
| `s` | Open the status viewer in combat; edit the seed on the main menu |
| `t` | Open the compendium from the main menu |
| `d` / `r` / `p` | Deck / relics / potions |
| `w` / `x` / `z` | Draw pile / discard pile / exhaust pile |
| `m` / `l` | View the map / combat log |
| `S` | Settings: theme, Vim keys |
| `q` / `Ctrl+C` | Quit; during a run `q` asks for confirmation first |

Every screen prints the keys that actually work at that moment along its bottom
edge, so there is no need to memorize the table.

**Combat status viewer.** In combat, press `s` for a three-layer view: first
pick your hero or a living enemy, then pick one of its status effects, then read
the effect's complete rules. The text fills in your current stack count, and
relic modifiers are reflected truthfully (for example, Paper Phrog makes
Vulnerable on enemies 75% instead of 50%). Number keys, `Enter` and the arrow
keys select, `n` / `b` turn pages, and `Esc` goes back one layer at a time.

**Fluid layout.** At the 80x24 minimum, every screen compacts into dense lines;
at 120x36 and up, card boxes, enemy panels and character portraits open up; at
132x45 five enemies each get a full portrait. Resizing the window mid-run never
breaks the frame. The default theme is light; press `S` to switch to dark or
turn on Vim keys (`hjkl` to move, off by default). `--no-color` or `NO_COLOR=1`
turns color off.

For the complete key table, Vim key details, layout, how to read combat and
where saves live, see **[Playing and the interface](docs/CONTROLS.en.md)**.

## Screenshots

None of these are mockups: each is the renderer's output for a real snapshot
fixture, drawn into SVG by `tools/gen-readme-shots.ts`, so it cannot drift from
the game interface.

**Main menu.** Four characters, Ascension and seed controls, the compendium and
settings entries, and the Ironclad's ASCII portrait.

![Main menu: four character cards, Ascension and seed settings, the compendium and settings entries and the Ironclad's ASCII portrait](docs/shots/menu.svg)

**Combat.** Enemy intents at the top, the hand and combat information in the
middle, and every creature tinted with the average color of its own artwork.

![Combat: the Ironclad against two Louses, with the hand shown in card boxes](docs/shots/combat.svg)

**Map.** The path scrolls with progress, remembers nodes you have visited, and
gives every icon a legend.

![Act 1 map: a burning elite, the legend and reachable paths](docs/shots/map.svg)

The merchant, settings, the inspect panel, and the same fight at 80x24 and
132x45 all appear in [Playing and the interface](docs/CONTROLS.en.md).

## Documentation

| Document | Contents |
| --- | --- |
| **[Installation guide](docs/INSTALL.en.md)** | Package managers, `PATH` on each platform, single-file install, updating, flags and environment variables, troubleshooting |
| **[Playing and the interface](docs/CONTROLS.en.md)** | Every key, Vim keys, the status viewer, the fluid layout, combat information, saves and color |
| **[Web edition](docs/WEB.en.md)** | Build and local preview, static deployment, localStorage saves, ports and terminal size |
| **[Contributing](docs/CONTRIBUTING.en.md)** | Development setup, scripts, layout, commit and release rules |
| **[Handover notes](docs/HANDOVER.en.md)** | What this fork changed, how localization is implemented, the web build and release flow, and known pitfalls |
| **[Legal notice](docs/LEGAL.en.md)** | Unofficial fan project, what is and is not included, icon copyright, and the no-warranty statement |

Before working on the code, read [AGENTS.en.md](AGENTS.en.md) at the repository
root for data sources, architecture boundaries and standing design decisions.
Every document is also available in Chinese, which is the default language.

## Development and verification

The code follows the upstream strict layering, and tests rather than good
intentions enforce the boundaries:

| Directory | Responsibility |
| --- | --- |
| `src/engine` | Pure deterministic core: RNG, action queue, damage resolution. No DOM, Bun/Node APIs or clock; randomness comes only from the seed |
| `src/content` | Content bundle: cards, relics, potions, powers, enemies, events. Numbers come from `data/corpus/*.json` |
| `src/cli` | Terminal interface. `render/ input/ state/ text/` are pure and snapshot-testable; on the terminal side only `term/ io/ app.ts main.ts` touch the system |
| `src/cli/web` | Browser shell: xterm.js terminal and localStorage saves, with no game logic added |
| `data/corpus` | Audited factual data, read by `tests/`, `tools/`, and the copy tables in `src/cli/text/`, never imported by the engine |
| `tools` | Build, generator and audit tools |

```sh
bun test            # full test suite
bun run fuzz        # long-run combat fuzzing; run after changing the engine or run layer
bun run fixtures    # regenerate UI snapshots under tests/cli/fixtures
bun run shots       # regenerate README screenshots under docs/shots
bun run build       # compile a single-file binary for this platform into dist/
bun run web         # bundle the web edition into dist-web/
bun run web:serve   # preview the web edition at http://127.0.0.1:3030
```

UI snapshots, screenshots and ASCII portraits are generated files and must not
be edited by hand. A player-visible change needs the `package.json` version
bumped in the same commit, with generated files rebuilt. Before publishing the
web edition, copy the build from `dist-web/` into `docs/web/` and delete old
chunk files. The full contribution flow and release rules are in
[Contributing](docs/CONTRIBUTING.en.md).

## About the AI in this repository

Most of the code in this repository was written by large language models under
human guidance and review: that is true of the upstream project, and it is true
of this fork's Chinese localization, browser edition and later fixes as well.
This is not a disclaimer bolted on afterwards; it is how the project was built,
and it explains why this repository leans so heavily on mechanical verification.
Snapshot fixtures, corpus audits and architecture boundary tests exist so that
generated code faces checks anyone can reproduce, rather than trust based on
impressions.

- **Read before you trust.** Correctness rests on tests, audits and data, not on
  who is credited. When code and corpus disagree, the corpus wins.
- **Contributions are judged by the code, not by whose fingers typed it.**
  Whether code came from a human or an AI, it goes through the same review
  rules; disclose AI involvement in the PR description.
- **If you object in principle to AI-generated code, please do not contribute,
  and consider not using the project.** That is a coherent position; nobody
  here will try to talk you out of it. Forking, rewriting or leaving are all
  fine.

## Legal

Slay the CLI Chinese edition is an unofficial, non-commercial fan
reimplementation. It is not affiliated with Mega Crit Games LLC, nor endorsed,
sponsored or approved by it. The repository contains no game code. Event and
rules prose is rewritten; card, relic, status and similar names use the official
Simplified Chinese localization, and the English source lines kept in the event
table are lookup keys only and never shown as interface copy. The only game
artwork it includes is the official application icon `assets/icon.ico`, rotated
180 degrees to distinguish this project from the original and used to identify
the program. That icon is copyright Mega Crit Games LLC. The other ASCII
portraits are derived works emitted by generators.
This is no substitute for owning the original game:
**please buy [Slay the Spire](https://store.steampowered.com/app/646570/Slay_the_Spire/).**
The complete notice is in [docs/LEGAL.en.md](docs/LEGAL.en.md).

Upstream project: [slay-the-cli](https://github.com/anthonykrivonos/slay-the-cli).
Thanks to the upstream author and to all the community projects that share game
data and documentation openly.
