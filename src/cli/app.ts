// The app loop: owns the GameState + UiState pair, turns key bytes into
// actions (keymap), engine Commands into advance() + save-per-advance, and
// repaints a full frame per keypress (synchronized output, no diffing).

import { createRun, advance, type GameState, type Command, type GameEvent } from "../engine/game";
import { buildBaseContentBundle } from "../content";
import type { ContentBundle } from "../engine/content/defs";
import type { TerminalPort } from "./term/terminal";
import { parseKeys } from "./term/keys";
import { SYNC_START, SYNC_END, CURSOR_HOME, CLEAR_TO_EOL } from "./term/ansi";
import { renderFrame } from "./render/frame";
import { THEME_PLAIN, themeFor, type Theme } from "./render/theme";
import { buildView } from "./state/view";
import { initialUiState, resetRunUi, pushLog, pushLogLines, applyUiAction, type UiState } from "./state/uiState";
import { mapKey } from "./input/keymap";
import { isAppAction, type AppUiAction } from "./input/actions";
import {
  bumpSeed,
  cardName,
  characterName,
  chestLootSummary,
  clampAscension,
  isCharacterId,
  seedLabel,
  wordSeed,
  type UICharacterId,
} from "./text/runlogic";
import { zhEngineError } from "./text/engineErrors";
import type { SaveIo } from "./io/saves";
import { addPlayTime } from "../engine/run/scoring";

export interface AppOptions {
  seed?: string;
  character?: UICharacterId;
  ascension?: number;
  noColor?: boolean;
}

export interface AppDeps {
  term: TerminalPort;
  saves: SaveIo;
  options?: AppOptions;
  bundle?: ContentBundle;
  /** startup update check result (main.ts does the io; see io/update.ts) */
  update?: { behind: number } | null;
  /** Injectable wall clock so timing can be tested without waiting. */
  clock?: AppClock;
}

export interface AppClock {
  now(): number;
  every(ms: number, cb: () => void): () => void;
}

export interface AppResult {
  game: GameState | null;
  ui: UiState;
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function runApp(deps: AppDeps): Promise<AppResult> {
  const { term, saves } = deps;
  const options = deps.options ?? {};
  const bundle = deps.bundle ?? buildBaseContentBundle();
  const clock: AppClock = deps.clock ?? {
    now: () => Date.now(),
    every: (ms, cb) => {
      const id = setInterval(cb, ms);
      return () => clearInterval(id);
    },
  };
  let lastTick = clock.now();
  const prefs = saves.readPrefs();
  const noColor = options.noColor === true || prefs.color === false;
  let theme: Theme = themeFor(prefs.theme ?? "light", noColor);
  let game: GameState | null = null;
  // A fresh word-and-date seed per launch (Burning_Blood_1211) unless a seed
  // was pinned on the command line or in the URL.
  const seedNames = [
    ...bundle.cards.values(),
    ...bundle.relics.values(),
    ...bundle.potions.values(),
    ...bundle.events.values(),
    ...bundle.monsters.values(),
  ].map((def) => def.name);
  let ui: UiState = initialUiState({
    seed: options.seed ?? wordSeed(seedNames, new Date(), Math.random),
    character: options.character ?? prefs.character,
    ascension: options.ascension ?? prefs.ascension,
    update: deps.update ?? null,
    vimKeys: prefs.vimKeys ?? false,
    theme: prefs.theme ?? "light",
  });

  /** Credit an active run up to this instant. Returns the elapsed milliseconds
   *  so the caller can persist the last sub-second portion before leaving. */
  const collectTime = (): number => {
    if (!game || ui.screen !== "run" || game.run.room?.kind === "gameOver") return 0;
    const now = clock.now();
    const dt = Math.max(0, now - lastTick);
    lastTick = now;
    if (dt > 0) addPlayTime(game.run, dt);
    return dt;
  };

  /** prefs.json is the menu's memory: whatever the next launch should come
   *  back to. Written on a new run and whenever a setting is flipped. */
  const savePrefs = (): void => {
    saves.writePrefs({
      seed: ui.seed,
      character: ui.character,
      ascension: ui.ascension,
      color: theme !== THEME_PLAIN,
      vimKeys: ui.vimKeys,
      theme: ui.theme,
    });
  };

  const refreshMenuSave = (): void => {
    const saved = saves.readSave();
    if (!saved) {
      ui = { ...ui, menuSave: null };
      return;
    }
    const name = characterName(bundle, saved.run.character);
    const desc =
      saved.run.room?.kind === "gameOver"
        ? "本局已结束"
        : `${name} 进阶${saved.run.ascension} - 第${saved.run.floor}层 - 第${saved.run.act}幕`;
    ui = { ...ui, menuSave: { desc } };
  };
  refreshMenuSave();

  /** Monster roster by slot, so the log names creatures instead of "Enemy 1".
   *  The killing blow clears the combat, so the pre-advance state is the
   *  fallback - otherwise the last line of every fight loses its name. */
  const rosterOf = (from: GameState | null): string[] =>
    (from?.combat?.monsters ?? []).map((m) => bundle.monsters.get(m.id)?.name ?? m.id);

  const absorbEvents = (events: GameEvent[], was: GameState | null = null): void => {
    const live = rosterOf(game);
    ui = pushLog(ui, events, bundle, live.length > 0 ? live : rosterOf(was));
    // a card that lands in the deck with no screen of its own (Neow's random
    // rare, a Neow curse) is otherwise invisible: say so on the hint line
    const gained: string[] = [];
    for (const ev of events) {
      if (ev.event !== "deckCardObtained") continue;
      const p = (ev.payload ?? {}) as { defId?: string; upgrades?: number };
      gained.push(cardName(bundle, p.defId ?? "?", p.upgrades ?? 0));
    }
    if (gained.length > 0) ui = { ...ui, toast: `获得 ${gained.join("、")}` };
  };

  /** The browser shell paints the page behind the terminal; the terminal
   *  cannot (its cells are already filled). Only tell it when it changed. */
  let look: string | null | undefined = undefined;
  const applyLook = (): void => {
    if (theme.background === look) return;
    look = theme.background;
    term.setLook?.(theme.background);
  };

  const paint = (): void => {
    const cols = term.cols() || 80;
    const rows = term.rows() || 24;
    const view = buildView(game, ui, bundle);
    const lines = renderFrame(view, { cols, rows }, theme);
    applyLook();
    const frame =
      SYNC_START + CURSOR_HOME + theme.frame + lines.map((l) => l + CLEAR_TO_EOL).join("\r\n") + SYNC_END;
    term.write(frame);
  };

  const doAdvance = (cmd: Command): void => {
    if (!game) return;
    // Include the time since the last tick/second before the command can end
    // the run, so the settlement clock and score reflect the whole attempt.
    collectTime();
    const prev = game;
    ui = { ...ui, targeting: null };
    try {
      const next = advance(game, cmd, bundle);
      game = next;
      // overlays are the means of picking a command - a successful advance
      // closes them (the web UI closed its menus before advancing too)
      ui = { ...ui, choiceSel: [], choicePage: 0, overlays: [] };
      absorbEvents(next.eventLog, prev);
      if (cmd.cmd === "openChest" || cmd.cmd === "takeSapphireKey") {
        ui = { ...ui, lastLoot: chestLootSummary(prev, next, bundle) };
      } else if (cmd.cmd === "proceed" || cmd.cmd === "mapPick") {
        ui = { ...ui, lastLoot: null };
      }
      if (prev.run.room?.kind !== next.run.room?.kind) {
        ui = { ...ui, page: 0, mapScroll: 0, focus: null };
      }
      if (next.run.room?.kind === "event") {
        const nextView = buildView(next, ui, bundle);
        const s = nextView.screen;
        if (s.kind === "event" && s.matchKeep) {
          // A match screen always picks the engine's default focus for the
          // new phase: the card just flipped, the reward/continue prompt, or
          // the first card still available after confirming. Drop the old
          // event cursor while resolving it so a number key used before to
          // move the cursor cannot pull focus back to its former slot.
          const fresh = buildView(next, { ...ui, focus: null }, bundle).screen;
          if (fresh.kind === "event" && fresh.matchKeep) {
            ui = {
              ...ui,
              focus: fresh.list.focusI === null ? null : { scope: "event", idx: fresh.list.focusI },
            };
          }
        }
      }
      if (next.run.room?.kind === "gameOver") {
        saves.deleteSave();
      } else {
        saves.writeSave(next);
      }
    } catch (e) {
      const msg = errMsg(e);
      ui = { ...ui, toast: /invariant/i.test(msg) ? "当前不能这样做" : zhEngineError(msg) };
    }
  };

  const newRun = (): void => {
    savePrefs();
    let created: GameState;
    try {
      created = createRun({ seed: ui.seed, bundle, character: ui.character, ascension: ui.ascension });
    } catch (e) {
      ui = { ...ui, toast: zhEngineError(errMsg(e)) };
      return;
    }
    game = created;
    lastTick = clock.now();
    ui = resetRunUi({ ...ui, screen: "run", log: [] });
    absorbEvents(created.eventLog);
    saves.writeSave(created);
  };

  const continueRun = (): void => {
    const restored = saves.readSave();
    if (!restored) {
      ui = { ...ui, toast: "没有可用的存档" };
      return;
    }
    const prevGame = game;
    const prevUi = ui;
    game = restored;
    lastTick = clock.now();
    ui = resetRunUi({
      ...ui,
      screen: "run",
      seed: seedLabel(restored),
      character: isCharacterId(restored.run.character) ? restored.run.character : ui.character,
      ascension: clampAscension(restored.run.ascension),
    });
    ui = pushLogLines(ui, ["(已恢复存档)"]);
    try {
      // stale/incompatible saves from an older engine build blow up on first
      // render - probe once, discard and recover to the menu if so
      renderFrame(buildView(game, ui, bundle), { cols: 100, rows: 30 }, THEME_PLAIN);
    } catch {
      saves.deleteSave();
      game = prevGame;
      ui = { ...prevUi, screen: "menu", menuSave: null, toast: "存档来自旧版本，已丢弃" };
    }
  };

  const backToMenu = (): void => {
    if (collectTime() > 0 && game) saves.writeSave(game);
    ui = resetRunUi({ ...ui, screen: "menu" });
    refreshMenuSave();
  };

  const rerun = (): void => {
    if (!game) return;
    ui = {
      ...ui,
      seed: bumpSeed(seedLabel(game)),
      character: isCharacterId(game.run.character) ? game.run.character : ui.character,
      ascension: clampAscension(game.run.ascension),
    };
    newRun();
  };

  return new Promise<AppResult>((resolve) => {
    let done = false;
    let stopClock: (() => void) | null = null;
    const quit = (): void => {
      if (done) return;
      done = true;
      stopClock?.();
      stopClock = null;
      if (collectTime() > 0 && game) saves.writeSave(game);
      term.restore();
      resolve({ game, ui });
    };

    const handleAppAction = (act: AppUiAction): void => {
      switch (act.type) {
        case "newRun":
          newRun();
          break;
        case "continueRun":
          continueRun();
          break;
        case "backToMenu":
          backToMenu();
          break;
        case "rerun":
          rerun();
          break;
        case "quit":
          quit();
          break;
      }
    };

    term.setup();
    paint();

    term.onResize(() => {
      if (!done) paint();
    });

    // NOTE: a scripted fakeTerminal delivers its keys synchronously inside
    // this registration, so everything the handler needs exists already.
    term.onData((chunk) => {
      if (done) return;
      for (const key of parseKeys(chunk)) {
        if (done) break;
        ui = { ...ui, toast: null }; // toasts live until the next keypress
        if (key.kind === "ctrlC") {
          quit(); // save is per-advance, so Ctrl+C is always a safe exit
          break;
        }
        const view = buildView(game, ui, bundle);
        const action = mapKey(key, view);
        if (!action) continue;
        if (action.kind === "cmd") {
          doAdvance(action.cmd);
        } else if (isAppAction(action.act)) {
          handleAppAction(action.act);
        } else {
          ui = applyUiAction(ui, action.act);
          // the reducer stays pure, so the setting-flipping actions get their
          // side effects here rather than inside it
          if (action.act.type === "toggleVimKeys") savePrefs();
          if (action.act.type === "toggleTheme") {
            theme = themeFor(ui.theme, noColor);
            savePrefs();
          }
        }
      }
      if (!done) paint();
    });

    if (!done) {
      lastTick = clock.now();
      stopClock = clock.every(1000, () => {
        if (done) return;
        if (ui.screen !== "run" || !game || game.run.room?.kind === "gameOver") return;
        if (collectTime() === 0) return;
        saves.writeSave(game);
        paint();
      });
    }
  });
}
