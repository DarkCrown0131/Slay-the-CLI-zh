// Match and Keep: twelve fixed rows inside an outer frame under the event
// title, numeric keys that follow the cursor's half of the board, and a
// focused card or Continue prompt that locks the board until it is confirmed.

import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runApp } from "../../src/cli/app";
import { fakeTerminal } from "../../src/cli/term/terminal";
import { makeSaveIo } from "../../src/cli/io/saves";
import { mapKey } from "../../src/cli/input/keymap";
import type { Key } from "../../src/cli/term/keys";
import { advance, createRun, type GameState } from "../../src/engine/game";
import { buildView, type SimpleListScreen } from "../../src/cli/state/view";
import { initialUiState, type UiState } from "../../src/cli/state/uiState";
import { renderFrame } from "../../src/cli/render/frame";
import { THEME_PLAIN } from "../../src/cli/render/theme";
import { stripAnsi, visibleWidth } from "../../src/cli/term/ansi";
import { cardName } from "../../src/cli/text/runlogic";
import { bundle } from "./fixtures";
import { makeTestCtx } from "../run/runCtx";

type MatchData = {
  cards: (string | null)[];
  board: number[];
  matched: boolean[];
  attempts: number;
  first: number | null;
  pending?: [number, number] | null;
};

function matchEvent(seed = "PROBE_MK"): GameState {
  const s = createRun({ seed, bundle, character: "IRONCLAD", ascension: 0 });
  s.run.room = { kind: "event", eventId: "MATCH_AND_KEEP" };
  const { ctx, saveRng } = makeTestCtx(s, bundle);
  bundle.events.get("MATCH_AND_KEEP")!.onEnter?.(ctx);
  saveRng();
  return s;
}

function matchData(s: GameState): MatchData {
  const room = s.run.room;
  if (room?.kind !== "event") throw new Error("not in an event");
  return room.data as MatchData;
}

const runUi = (page = 0): UiState => ({
  ...initialUiState({ seed: "PROBE_MK" }),
  screen: "run",
  page,
});

function matchScreen(s: GameState, ui = runUi()): SimpleListScreen {
  const view = buildView(s, ui, bundle);
  if (view.screen.kind !== "event" || !view.screen.matchKeep) throw new Error("not a Match and Keep view");
  return view.screen;
}

function plainFrames(s: GameState, ui = runUi()): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [cols, rows] of [[80, 24], [100, 30], [132, 45]] as const) {
    const view = buildView(s, ui, bundle);
    const plain = renderFrame(view, { cols, rows }, THEME_PLAIN).map(stripAnsi);
    expect(plain).toHaveLength(rows);
    expect(plain.every((line) => visibleWidth(line) === cols)).toBe(true);
    out[`${cols}x${rows}`] = plain.join("\n");
  }
  return out;
}

function expectFramedBoard(text: string): void {
  const lines = text.split("\n");
  const top = lines.findIndex((line) => /^ *\+-{40}\+ *$/.test(line));
  expect(top).toBeGreaterThan(0);
  const margin = lines[top]!.indexOf("+");
  const trailing = " |" + " ".repeat(visibleWidth(lines[top]!) - margin - 42);
  for (let i = 1; i <= 12; i++) {
    const row = lines[top + i]!;
    expect(row.startsWith(" ".repeat(margin) + "| ")).toBe(true);
    expect(row.endsWith(trailing)).toBe(true);
    expect(visibleWidth(row.slice(margin, row.lastIndexOf("|") + 1))).toBe(42);
  }
  expect(lines[top + 13]).toBe(lines[top]);
}

const ch = (c: string): Key => ({ kind: "char", ch: c });
const RIGHT: Key = { kind: "right" };
const ENTER: Key = { kind: "enter" };

describe("Match and Keep screen", () => {
  test("the board starts as twelve numbered rows below the title and the chances line", () => {
    const s = matchEvent();
    const screen = matchScreen(s);
    expect(screen.title).toBe("对对碰！");
    expect(screen.matchKeep?.phase).toBe("flip");
    expect(screen.list.items).toHaveLength(12);
    expect(screen.list.pages).toBe(1);
    expect(screen.list.focusI).toBe(0);
    expect(screen.list.items.map((it) => it.key)).toEqual([
      "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", ".", ".",
    ]);
    expect(screen.list.items.every((it) => it.enabled)).toBe(true);
    expect(mapKey(ch("."), buildView(s, runUi(), bundle))).toBeNull();
    for (let i = 0; i < 12; i++) {
      expect(screen.list.items[i]!.label).toContain(`第 ${i + 1} 张牌`);
      expect(screen.list.items[i]!.label).toContain("未翻开");
    }

    for (const text of Object.values(plainFrames(s))) {
      const lines = text.split("\n");
      expect(lines[0]).toContain("生命 80/80");
      expect(lines[1]).toContain("对对碰！");
      const chances = text.indexOf("你还有 5 次机会");
      expect(chances).toBeGreaterThan(0);
      expect(text).toContain("已配对 0 对。");
      expect(chances).toBeGreaterThan(text.indexOf("已配对 0 对。"));
      expect(chances).toBeLessThan(text.indexOf("第 1 张牌"));
      expect(text).not.toContain("翻页");
      for (let i = 0; i < 12; i++) expect(text).toContain(`第 ${i + 1} 张牌`);
    }
  });

  test("all twelve rows sit inside one fixed-width outer frame at every height and phase", () => {
    let s = matchEvent();
    const d = matchData(s);
    const sizes = [[80, 24], [100, 30], [120, 36], [132, 45]] as const;
    const check = (state: GameState) => {
      for (const [cols, rows] of sizes) {
        const plain = renderFrame(buildView(state, runUi(), bundle), { cols, rows }, THEME_PLAIN).map(
          stripAnsi,
        );
        expect(plain).toHaveLength(rows);
        expect(plain.every((line) => visibleWidth(line) === cols)).toBe(true);
        expectFramedBoard(plain.join("\n"));
      }
    };
    check(s);

    const pair = d.board.map((pool, i) => (pool === 5 ? i : -1)).filter((i) => i !== -1);
    const [a, b] = pair as [number, number];
    s = advance(s, { cmd: "eventOption", i: a }, bundle);
    check(s);
    s = advance(s, { cmd: "eventOption", i: b }, bundle);
    expect(matchScreen(s).matchKeep?.phase).toBe("claim");
    check(s);

    const small = renderFrame(buildView(s, runUi(), bundle), { cols: 80, rows: 24 }, THEME_PLAIN)
      .map(stripAnsi)
      .join("\n");
    expect(small).toContain("已配对 0 对。  你还有 4 次机会");
    expect(small).toContain("造成 8 点伤害。");
    expect(small).toContain("给予 2 层易伤。");

    s = advance(s, { cmd: "eventOption", i: 12 }, bundle);
    check(s);
    const first = d.board.indexOf(0);
    const second = d.board.indexOf(1);
    s = advance(s, { cmd: "eventOption", i: first }, bundle);
    s = advance(s, { cmd: "eventOption", i: second }, bundle);
    expect(matchScreen(s).matchKeep?.phase).toBe("continue");
    check(s);
  });

  test("the last two rows use 1 and 2 when they own the cursor, and dots otherwise", () => {
    const s = matchEvent();
    const ui = runUi();
    ui.focus = { scope: "event", idx: 10 };
    const lastHalf = matchScreen(s, ui);
    expect(lastHalf.list.focusI).toBe(10);
    expect(lastHalf.list.items.slice(0, 10).every((it) => it.key === ".")).toBe(true);
    expect(lastHalf.list.items[10]!.key).toBe("1");
    expect(lastHalf.list.items[11]!.key).toBe("2");

    const view = buildView(s, ui, bundle);
    expect(mapKey(ch("1"), view)).toEqual({ kind: "cmd", cmd: { cmd: "eventOption", i: 10 } });
    expect(mapKey(ch("2"), view)).toEqual({ kind: "cmd", cmd: { cmd: "eventOption", i: 11 } });
    expect(mapKey(ch("."), view)).toBeNull();
  });

  test("a first flip puts the cursor on that disabled row while the rest stay selectable", () => {
    let s = matchEvent();
    const d = matchData(s);
    const first = d.board.findIndex((pool, i) => i < 10 && pool === 0);
    expect(first).toBeGreaterThanOrEqual(0);
    const zh = cardName(bundle, d.cards[d.board[first]!]!);

    s = advance(s, { cmd: "eventOption", i: first }, bundle);
    const screen = matchScreen(s);
    expect(screen.matchKeep?.phase).toBe("flip");
    expect(screen.list.items).toHaveLength(12);
    expect(screen.list.focusI).toBe(first);
    const flipped = screen.list.items[first]!;
    expect(flipped.enabled).toBe(false);
    expect(flipped.key).toBe(".");
    expect(flipped.label).toContain("已翻开：");
    expect(flipped.label).toContain(zh);
    expect(screen.list.items.every((it, i) => i === first || it.enabled)).toBe(true);
    expect(screen.intro.join("\n")).toContain("你还有 5 次机会");

    // The enabled first-ten rows still answer to their digits.
    const view = buildView(s, runUi(), bundle);
    const second = d.board.findIndex((pool, i) => i < 10 && i !== first && pool === 1);
    expect(mapKey(ch(String((second + 1) % 10)), view)).toEqual({
      kind: "cmd",
      cmd: { cmd: "eventOption", i: second },
    });
    // Enter on the just-flipped disabled row does nothing.
    expect(mapKey(ENTER, view)).toBeNull();
  });

  test("a match waits on a focused claim card, locks the board, then returns to the first open row", () => {
    let s = matchEvent();
    const d = matchData(s);
    const starter = d.board.map((pool, i) => (pool === 5 ? i : -1)).filter((i) => i !== -1);
    const [a, b] = starter as [number, number];
    const zh = cardName(bundle, d.cards[d.board[a]!]!);
    const bashBefore = s.run.deck.filter((c) => c.defId === "BASH").length;

    s = advance(s, { cmd: "eventOption", i: a }, bundle);
    s = advance(s, { cmd: "eventOption", i: b }, bundle);
    expect(matchData(s).attempts).toBe(1);
    expect(matchData(s).pending).toEqual([a, b]);

    const screen = matchScreen(s);
    expect(screen.matchKeep?.phase).toBe("claim");
    expect(screen.matchKeep?.promptI).toBe(12);
    expect(screen.matchKeep?.reward?.defId).toBe("BASH");
    expect(screen.matchKeep?.reward?.name).toBe(zh);
    expect(screen.list.focusI).toBe(12);
    expect(screen.list.total).toBe(13);
    expect(screen.list.items).toHaveLength(13);
    expect(screen.list.items.slice(0, 12).every((it) => !it.enabled && it.key === ".")).toBe(true);
    const prompt = screen.list.items[12]!;
    expect(prompt.key).toBe("1");
    expect(prompt.enabled).toBe(true);
    expect(prompt.label).toContain(zh);
    expect(screen.intro.join("\n")).toContain("你还有 4 次机会");
    const view = buildView(s, runUi(), bundle);
    expect(view.hint).toContain("[1/Enter] 领取");
    expect(mapKey(ch("1"), view)).toEqual({ kind: "cmd", cmd: { cmd: "eventOption", i: 12 } });
    expect(mapKey(ENTER, view)).toEqual({ kind: "cmd", cmd: { cmd: "eventOption", i: 12 } });

    for (const text of Object.values(plainFrames(s))) {
      expect(text).toContain("已配对 0 对。");
      expect(text).toContain("你还有 4 次机会");
      expect(text).toContain("第 12 张牌");
      expect(text.indexOf("第 12 张牌")).toBeLessThan(text.lastIndexOf(zh));
      expect(text).not.toContain("翻页");
    }

    s = advance(s, { cmd: "eventOption", i: 12 }, bundle);
    expect(matchData(s).attempts).toBe(1);
    expect(matchData(s).pending).toBeNull();
    expect(matchData(s).matched[a!]).toBe(true);
    expect(matchData(s).matched[b!]).toBe(true);
    expect(s.run.deck.filter((c) => c.defId === "BASH").length).toBe(bashBefore + 1);
    const firstOpen = d.board.findIndex((_, i) => i !== a && i !== b);
    const after = matchScreen(s);
    expect(after.matchKeep?.phase).toBe("flip");
    expect(after.list.items).toHaveLength(12);
    expect(after.list.focusI).toBe(firstOpen);
    for (const slot of [a, b]) {
      const item = after.list.items[slot!]!;
      expect(item.enabled).toBe(false);
      expect(item.key).toBe(".");
      expect(item.label).toContain("已配对：");
      expect(item.label).toContain(zh);
    }
    expect(after.intro.join("\n")).toContain("已配对 1 对。");
    expect(after.intro.join("\n")).toContain("你还有 4 次机会");
  });

  test("a mismatch shows Continue, then hides both cards and still ends after the fifth attempt", () => {
    let s = matchEvent();
    const d = matchData(s);
    const first = d.board.indexOf(0);
    const second = d.board.indexOf(1);
    const deckBefore = s.run.deck.length;

    s = advance(s, { cmd: "eventOption", i: first }, bundle);
    s = advance(s, { cmd: "eventOption", i: second }, bundle);
    expect(matchData(s).attempts).toBe(1);
    expect(matchData(s).pending).toEqual([first, second]);

    const screen = matchScreen(s);
    expect(screen.matchKeep?.phase).toBe("continue");
    expect(screen.matchKeep?.promptI).toBe(12);
    expect(screen.matchKeep?.reward).toBeNull();
    expect(screen.list.focusI).toBe(12);
    expect(screen.list.items).toHaveLength(13);
    expect(screen.list.items.slice(0, 12).every((it) => !it.enabled && it.key === ".")).toBe(true);
    const prompt = screen.list.items[12]!;
    expect(prompt.key).toBe("1");
    expect(prompt.enabled).toBe(true);
    expect(prompt.label).toBe("继续");
    expect(screen.intro.join("\n")).toContain("你还有 4 次机会");
    const view = buildView(s, runUi(), bundle);
    expect(view.hint).toContain("[1/Enter] 继续");
    expect(mapKey(ch("1"), view)).toEqual({ kind: "cmd", cmd: { cmd: "eventOption", i: 12 } });
    expect(mapKey(ENTER, view)).toEqual({ kind: "cmd", cmd: { cmd: "eventOption", i: 12 } });
    for (const text of Object.values(plainFrames(s))) {
      expect(text).toContain("继续");
      expect(text).toContain("你还有 4 次机会");
      expect(text).not.toContain("翻页");
    }

    s = advance(s, { cmd: "eventOption", i: 12 }, bundle);
    expect(matchData(s).pending).toBeNull();
    expect(matchData(s).attempts).toBe(1);
    expect(s.run.deck.length).toBe(deckBefore);
    const after = matchScreen(s);
    expect(after.matchKeep?.phase).toBe("flip");
    expect(after.list.items[first]!.enabled).toBe(true);
    expect(after.list.items[first]!.label).toContain("未翻开");
    expect(after.list.items[second]!.enabled).toBe(true);
    expect(after.list.items[second]!.label).toContain("未翻开");
    expect(after.list.focusI).toBe(0);

    // Four more mismatches: the fifth attempt stays on screen until Continue.
    for (let k = 0; k < 4; k++) {
      s = advance(s, { cmd: "eventOption", i: first }, bundle);
      s = advance(s, { cmd: "eventOption", i: second }, bundle);
      expect(s.run.room?.kind).toBe("event");
      expect(matchData(s).pending).toEqual([first, second]);
      if (k < 3) s = advance(s, { cmd: "eventOption", i: 12 }, bundle);
    }
    expect(matchData(s).attempts).toBe(5);
    const last = matchScreen(s);
    expect(last.matchKeep?.phase).toBe("continue");
    expect(last.matchKeep?.remaining).toBe(0);
    expect(last.intro.join("\n")).toContain("你还有 0 次机会");
    s = advance(s, { cmd: "eventOption", i: 12 }, bundle);
    expect(s.run.room?.kind).toBe("map");
  });
});

describe("Match and Keep keyboard flow", () => {
  test("digits and arrows move the cursor; Enter claims a match and returns to the first open card", async () => {
    const dir = mkdtempSync(join(tmpdir(), "slay-matchkeep-"));
    try {
      const saves = makeSaveIo(dir);
      saves.writeSave(matchEvent());
      const term = fakeTerminal({
        cols: 80,
        rows: 24,
        // c: continue, 6: flip slot 5, right: move to slot 6, Enter: flip it,
        // Enter: claim BASH, Enter: flip the first open slot again, quit.
        script: ["c", "6", "\x1b[C", "\r", "\r", "\r", "\x03"],
      });
      const result = await runApp({ term, saves, options: { noColor: true } });
      expect(result.game).not.toBeNull();
      const s = result.game!;
      const d = matchData(s);
      expect(d.attempts).toBe(1);
      expect(d.matched[5]).toBe(true);
      expect(d.matched[6]).toBe(true);
      expect(d.pending).toBeNull();
      expect(d.first).toBe(0);
      expect(s.run.deck.filter((c) => c.defId === "BASH").length).toBe(2);
      expect(result.ui.focus).toEqual({ scope: "event", idx: 0 });
      const frames = term.output.filter((o) => o.includes("\x1b[H")).map(stripAnsi);
      expect(frames.some((f) => f.includes("你还有 4 次机会"))).toBe(true);
      expect(frames.some((f) => f.includes("已配对：痛击"))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("right arrow walks enabled rows and number keys still follow the first-ten half", async () => {
    const dir = mkdtempSync(join(tmpdir(), "slay-matchkeep-"));
    try {
      const saves = makeSaveIo(dir);
      saves.writeSave(matchEvent());
      const term = fakeTerminal({
        cols: 80,
        rows: 24,
        // c, 6: flip slot 5; right: skip the disabled slot to 6; Enter: flip
        // it; Enter: claim; then 2: flip slot 1 from the reset cursor.
        script: ["c", "6", "\x1b[C", "\r", "\r", "2", "\x03"],
      });
      const result = await runApp({ term, saves, options: { noColor: true } });
      expect(result.game).not.toBeNull();
      const d = matchData(result.game!);
      expect(d.attempts).toBe(1);
      expect(d.matched[5]).toBe(true);
      expect(d.matched[6]).toBe(true);
      expect(d.pending).toBeNull();
      expect(d.first).toBe(1);
      expect(result.ui.focus).toEqual({ scope: "event", idx: 1 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
