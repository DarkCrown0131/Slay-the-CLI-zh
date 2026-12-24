import { describe, expect, test } from "bun:test";
import { mapKey } from "../../src/cli/input/keymap";
import { buildView, type GameOverView } from "../../src/cli/state/view";
import { applyUiAction } from "../../src/cli/state/uiState";
import { renderGameOver } from "../../src/cli/render/gameOver";
import { THEME_PLAIN } from "../../src/cli/render/theme";
import type { Key } from "../../src/cli/term/keys";
import { visibleWidth } from "../../src/cli/term/ansi";
import { bundle, fxGameOverDefeat, fxGameOverScores, fxGameOverScoresPage2, type Fixture } from "./fixtures";

const ch = (c: string): Key => ({ kind: "char", ch: c });
const TAB: Key = { kind: "tab" };
const DOWN: Key = { kind: "down" };
const RIGHT: Key = { kind: "right" };
const UP: Key = { kind: "up" };

function viewOf(f: Fixture) {
  return buildView(f.game, f.ui, bundle);
}

function screenOf(f: Fixture): GameOverView {
  const screen = viewOf(f).screen;
  if (screen.kind !== "gameOver") throw new Error(`expected gameOver, got ${screen.kind}`);
  return screen;
}

describe("game-over score settlement", () => {
  test("the full fixture has two columns' worth of earned rows per page and a fixed total", () => {
    const screen = screenOf(fxGameOverScores());
    expect(screen.scoreRows).toHaveLength(21);
    expect(screen.scorePage).toBe(0);
    expect(screen.scorePages).toBe(2);
    expect(screen.totalScore).toBe(1425);
    expect(screen.elapsed).toBe("00:44:59");
    expect(screen.scoreRows[0]).toEqual({
      label: "攀爬的楼层 (50)",
      points: 250,
      pointsText: "+250",
    });
    expect(screen.scoreRows.some((r) => r.label === "便便" && r.pointsText === "-1")).toBe(true);

    const p2 = screenOf(fxGameOverScoresPage2());
    expect(p2.scorePage).toBe(1);
    expect(p2.scoreRows.at(-1)).toEqual({ label: "进阶 (5)", points: 190, pointsText: "+190" });
  });

  test("the renderer puts two rows per line, leaves an odd last row on the left, and keeps the footer", () => {
    const first = renderGameOver(screenOf(fxGameOverScores()), 100, 30, THEME_PLAIN);
    const second = renderGameOver(screenOf(fxGameOverScoresPage2()), 100, 30, THEME_PLAIN);

    const firstFloors = first.find((l) => l.includes("攀爬的楼层"))!;
    const firstEnemies = first.find((l) => l.includes("杀死的敌人"))!;
    expect(firstFloors).toBe(firstEnemies); // both columns share one line
    expect(firstFloors).toContain("+250");
    expect(firstFloors).toContain("+6");
    expect(first.some((l) => l.includes("第 1/2 页"))).toBe(true);
    expect(first.join("\n")).toContain("总分：1425");
    expect(first.join("\n")).toContain("再来一局");
    expect(first.join("\n")).toContain("主菜单");
    expect(first.join("\n")).toContain("1  再来一局");
    expect(first.join("\n")).toContain("2  主菜单");
    expect(first.join("\n")).toContain("同样的英雄，下一个种子");
    expect(first.join("\n")).toContain("返回主菜单");

    const left = second.find((l) => l.includes("平淡是真"))!;
    const last = second.find((l) => l.includes("进阶 (5)"))!;
    expect(last.indexOf("进阶 (5)")).toBe(left.indexOf("平淡是真"));
    expect(last).not.toContain("+190+190");
    expect(last.trimEnd().endsWith("+190")).toBe(true);
    // Footer (pager, total, actions) is still present after the last page's rows.
    expect(second.join("\n")).toContain("第 2/2 页");
    expect(second.join("\n")).toContain("总分：1425");
  });

  test("score pages use n/b/arrows, never consume Tab or the fixed actions", () => {
    const page0 = viewOf(fxGameOverScores());
    expect(page0.hint).toContain("[n/b/方向键] 翻页");
    expect(mapKey(ch("n"), page0)).toEqual({ kind: "ui", act: { type: "page", delta: 1 } });
    expect(mapKey(ch("b"), page0)).toBeNull();
    expect(mapKey(DOWN, page0)).toEqual({ kind: "ui", act: { type: "page", delta: 1 } });
    expect(mapKey(RIGHT, page0)).toEqual({ kind: "ui", act: { type: "page", delta: 1 } });
    expect(mapKey(UP, page0)).toBeNull();
    const tab = mapKey(TAB, page0);
    expect(tab?.kind === "ui" && tab.act.type).toBe("focusSet");
    expect(mapKey(ch("m"), page0)).toEqual({ kind: "ui", act: { type: "backToMenu" } });

    const page1 = viewOf(fxGameOverScoresPage2());
    expect(mapKey(ch("n"), page1)).toBeNull();
    expect(mapKey(ch("b"), page1)).toEqual({ kind: "ui", act: { type: "page", delta: -1 } });
    expect(mapKey(UP, page1)).toEqual({ kind: "ui", act: { type: "page", delta: -1 } });
    expect(mapKey(DOWN, page1)).toBeNull();
    expect(mapKey(ch("1"), page1)).toEqual({ kind: "ui", act: { type: "rerun" } });
    expect(mapKey(ch("2"), page1)).toEqual({ kind: "ui", act: { type: "backToMenu" } });
  });

  test("a single-page game over keeps arrows for action focus and n for a new run", () => {
    const v = viewOf(fxGameOverDefeat());
    const down = mapKey(DOWN, v);
    const up = mapKey(UP, v);
    expect(down?.kind).toBe("ui");
    expect(down?.kind === "ui" && down.act.type).toBe("focusSet");
    expect(up?.kind).toBe("ui");
    expect(up?.kind === "ui" && up.act.type).toBe("focusSet");
    expect(mapKey(ch("n"), v)).toEqual({ kind: "ui", act: { type: "rerun" } });
    expect(mapKey(ch("m"), v)).toEqual({ kind: "ui", act: { type: "backToMenu" } });
  });

  test("the actions keep their pre-settlement descriptions and behaviour", () => {
    const f = fxGameOverDefeat();
    const v = viewOf(f);
    const items = (v.screen as GameOverView).list.items;
    expect(items.map((it) => [it.label, it.sub])).toEqual([
      ["再来一局", "同样的英雄，下一个种子"],
      ["主菜单", "返回主菜单"],
    ]);
    expect(mapKey(ch("1"), v)).toEqual({ kind: "ui", act: { type: "rerun" } });
    expect(mapKey(ch("2"), v)).toEqual({ kind: "ui", act: { type: "backToMenu" } });

    const focused = mapKey(DOWN, v);
    if (focused?.kind !== "ui") throw new Error("expected the down key to focus an action");
    const next = buildView(f.game, applyUiAction(f.ui, focused.act), bundle);
    expect(next.tooltip?.lines).toEqual(["同样的英雄，下一个种子"]);
  });

  test("the action box borders align with their sides at every supported size", () => {
    const cols = (line: string, glyph: string): number[] =>
      [...line].flatMap((c, i) => (c === glyph ? [visibleWidth([...line].slice(0, i).join(""))] : []));
    for (const [width, height] of [[80, 24], [100, 30], [120, 36]] as const) {
      const lines = renderGameOver(screenOf(fxGameOverScores()), width, height, THEME_PLAIN);
      const edges = lines.filter((l) => l.includes("+---"));
      expect(edges).toHaveLength(2);
      const corners = cols(edges[0]!, "+");
      expect(corners).toHaveLength(4);
      expect(cols(edges[1]!, "+")).toEqual(corners);
      const label = lines.find((l) => l.includes("1  再来一局"))!;
      const desc = lines.find((l) => l.includes("同样的英雄，下一个种子"))!;
      expect(cols(label, "|")).toEqual(corners);
      expect(cols(desc, "|")).toEqual(corners);
    }
  });

  test("the view clamps an out-of-range page at both ends", () => {
    let ui = fxGameOverScores().ui;
    ui = applyUiAction(ui, { type: "page", delta: -1 });
    expect(ui.page).toBeLessThanOrEqual(0);
    ui = applyUiAction(ui, { type: "page", delta: 99 });
    expect(screenOf({ ...fxGameOverScores(), ui }).scorePage).toBe(1);
  });
});
