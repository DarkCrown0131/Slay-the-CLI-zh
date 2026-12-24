import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runApp } from "../../src/cli/app";
import { fakeTerminal } from "../../src/cli/term/terminal";
import { makeSaveIo } from "../../src/cli/io/saves";
import { stripAnsi } from "../../src/cli/term/ansi";
import { formatPlayTime } from "../../src/cli/text/scoring";

function fakeClock(start = 0) {
  let now = start;
  const callbacks = new Set<() => void>();
  return {
    clock: {
      now: () => now,
      every: (_ms: number, cb: () => void) => {
        callbacks.add(cb);
        return () => callbacks.delete(cb);
      },
    },
    advance(ms: number) {
      now += ms;
    },
    tick() {
      for (const cb of [...callbacks]) cb();
    },
    get active() {
      return callbacks.size;
    },
  };
}

function lastFrame(term: ReturnType<typeof fakeTerminal>): string {
  const frame = [...term.output].reverse().find((o) => o.includes("\x1b[H"));
  return stripAnsi(frame ?? "");
}

describe("run play-time clock", () => {
  test("the header ticks while playing, pauses off-run, and the final part-second is saved", async () => {
    const dir = mkdtempSync(join(tmpdir(), "slay-clock-"));
    const saves = makeSaveIo(dir);
    const elapsed = fakeClock(1000);
    const term = fakeTerminal({ cols: 120, rows: 36 });
    const done = runApp({
      term,
      saves,
      clock: elapsed.clock,
      options: { seed: "TIMECLOCK", character: "IRONCLAD", noColor: true },
    });

    // Menu time does not enter the run's clock.
    elapsed.advance(500);
    term.feed("n");
    expect(saves.readSave()?.run.score?.playTimeMs).toBe(0);
    elapsed.advance(12340);
    elapsed.tick();
    expect(saves.readSave()?.run.score?.playTimeMs).toBe(12340);
    expect(lastFrame(term)).toContain("00:00:12");

    // Quitting between ticks still persists the final sub-second interval.
    elapsed.advance(2660);
    term.feed("q");
    term.feed("y");
    const result = await done;
    expect(result.game?.run.score?.playTimeMs).toBe(15000);
    expect(saves.readSave()?.run.score?.playTimeMs).toBe(15000);
    expect(elapsed.active).toBe(0);

    // Continue in a fresh process (wall clock starts at an arbitrary value) and
    // carry the old play time forward.
    const resumedAt = fakeClock(500000);
    const term2 = fakeTerminal({ cols: 120, rows: 36 });
    const done2 = runApp({
      term: term2,
      saves,
      clock: resumedAt.clock,
      options: { noColor: true },
    });
    term2.feed("c");
    expect(saves.readSave()?.run.score?.playTimeMs).toBe(15000);
    resumedAt.advance(2300);
    resumedAt.tick();
    expect(saves.readSave()?.run.score?.playTimeMs).toBe(17300);
    expect(lastFrame(term2)).toContain("00:00:17");
    term2.feed("q");
    term2.feed("y");
    const result2 = await done2;
    expect(result2.game?.run.score?.playTimeMs).toBe(17300);
    expect(saves.readSave()?.run.score?.playTimeMs).toBe(17300);
    expect(resumedAt.active).toBe(0);

    rmSync(dir, { recursive: true, force: true });
  });

  test("hh:mm:ss keeps counting past 100 hours", () => {
    expect(formatPlayTime(0)).toBe("00:00:00");
    expect(formatPlayTime(59_999)).toBe("00:00:59");
    expect(formatPlayTime(3_661_000)).toBe("01:01:01");
    expect(formatPlayTime(360_000_000)).toBe("100:00:00");
    expect(formatPlayTime(-50)).toBe("00:00:00");
  });
});
