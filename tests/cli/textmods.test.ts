// Corpus text modules: markup resolution shared by card/relic/potion/power
// text, with real corpus entries spot-checked.

import { test, expect, describe } from "bun:test";
import { resolveMarkup } from "../../src/cli/text/markup";
import { relicText, relicLines, relicGlossary } from "../../src/cli/text/relictext";
import { potionText, potionLines } from "../../src/cli/text/potiontext";
import { powerText } from "../../src/cli/text/powertext";
import { cardRulesText, cardGlossary } from "../../src/cli/text/cardtext";
import { glossary, keywordsIn } from "../../src/cli/text/keywords";
import { visibleWidth } from "../../src/cli/term/ansi";
import { RELIC_ZH } from "../../src/cli/text/zh-names";
import potionsCorpus from "../../data/corpus/potions.json";

describe("resolveMarkup", () => {
  test("upgrade branches, links, keywords, energy glyphs", () => {
    expect(resolveMarkup("Deal [6|9] damage.", false)).toBe("Deal 6 damage.");
    expect(resolveMarkup("Deal [6|9] damage.", true)).toBe("Deal 9 damage.");
    expect(resolveMarkup("{{QueryLink|Cards|type:Attack|Attack}}", false)).toBe("Attack");
    expect(resolveMarkup("Enter $Calm.", false)).toBe("Enter Calm.");
    expect(resolveMarkup("Gain @GE.", false)).toBe("Gain [E].");
    expect(resolveMarkup("a<br>b", false)).toBe("a\nb");
    expect(resolveMarkup("gain 2 [[Potions|Potion]] slots", false)).toBe("gain 2 Potion slots");
    expect(resolveMarkup("Gain [[Gold]].", true)).toBe("Gain Gold.");
  });
});

describe("relicText", () => {
  test("resolves a real relic and is renderable", () => {
    const t = relicText("AKABEKO");
    expect(t).toContain("攻击");
    expect(t).toContain("8 点伤害");
    // 汉化后文本层直出中文，渲染器按列测量（见 term/ansi.ts）：不再要求
    // 纯 ASCII，但 toAscii 的 "?" 替换残留和控制字符仍会让帧失败。
    expect(t).not.toContain("?");
    expect(visibleWidth(t)).toBeGreaterThan(0);
    for (const ch of t) {
      const code = ch.codePointAt(0)!;
      expect(code).toBeGreaterThanOrEqual(0x20);
      expect(code).not.toBe(0x7f);
    }
  });
  test("unknown id -> empty string", () => {
    expect(relicText("NOT_A_RELIC")).toBe("");
    expect(relicLines("NOT_A_RELIC")).toEqual([]);
  });
  // A <br> relic spliced into a composed row (the shop's relic line, the
  // relics overlay sub) used to put a literal newline into a frame that has
  // to be exactly rows x cols.
  test("a <br> relic is one line for rows, two lines for boxes", () => {
    expect(relicText("BOTTLED_FLAME")).not.toContain("\n");
    expect(relicLines("BOTTLED_FLAME")).toEqual([
      "拾起时，选择一张攻击牌。",
      "每场战斗开始时，这张牌会在你的牌组中。",
    ]);
    expect(relicText("BOTTLED_FLAME")).toBe(relicLines("BOTTLED_FLAME").join(" "));
    for (const id of ["BOTTLED_FLAME", "BOTTLED_LIGHTNING", "BOTTLED_TORNADO", "BLUE_CANDLE", "TINY_HOUSE"]) {
      expect(relicText(id)).not.toContain("\n");
    }
  });
  test("uses the official relic names and their actual effects", () => {
    expect(RELIC_ZH.GREMLIN_VISAGE).toBe("地精容貌");
    expect(RELIC_ZH.NLOTHS_HUNGRY_FACE).toBe("恩洛斯的饥饿的脸");
    expect(RELIC_ZH.SSSERPENT_HEAD).toBe("蛇的头");
    expect(relicText("HOLY_WATER")).toBe("替换至纯之水。每场战斗开始时，将 3 张奇迹加入你的手牌。");
    expect(relicText("GREMLIN_VISAGE")).toBe("每场战斗开始时，你拥有 1 层虚弱。");
    expect(relicText("NLOTHS_HUNGRY_FACE")).toBe("你打开的下一个非首领宝箱将是空的。");
    expect(relicText("SSSERPENT_HEAD")).toBe("每当你进入一个未知房间时，获得 50 枚金币。");
  });
});

describe("potionText", () => {
  test("resolves a real potion", () => {
    expect(potionText("AMBROSIA")).toBe("进入神格状态。");
    expect(potionText("NOT_A_POTION")).toBe("");
  });
  // 35 of the 42 potions write potency as [base|doubled], and the doubled
  // branch is what is true while Sacred Bark is held.
  test("Sacred Bark picks the doubled branch", () => {
    expect(potionText("BLOCK_POTION")).toBe("获得 12 点格挡。");
    expect(potionText("BLOCK_POTION", true)).toBe("获得 24 点格挡。");
    expect(potionLines("FIRE_POTION", true).join(" ")).toContain("40");
  });
});

describe("keyword glossary", () => {
  test("reads $tokens off the raw markup, not the resolved prose", () => {
    expect(keywordsIn("Deal [8|10] damage.<br>Apply [2|3] $Vulnerable. $Exhaust.")).toEqual([
      "Vulnerable",
      "Exhaust",
    ]);
    // two-word keywords, inflections, and the words too basic to explain
    expect(keywordsIn("Gain [6|8] $Plated Armor.")).toEqual(["Plated Armor"]);
    expect(keywordsIn("Apply [2|3] $Lock On.")).toEqual(["Lock On"]);
    expect(keywordsIn("You can no longer become $Weakened.")).toEqual(["Weak"]);
    expect(keywordsIn("Gain [12|24] $Block. Gain @GE.")).toEqual([]);
  });
  test("numbers come from the corpus, never from here", () => {
    // powers.json, with the count the card itself wrote filled into its X
    expect(glossary(["Apply 2 $Vulnerable."])).toEqual([
      { name: "易伤", text: "接下来 2 回合内，从攻击牌受到的伤害增加 50%。" },
    ]);
    // and left generic when the text names no count
    expect(glossary(["If the enemy has $Vulnerable, deal 3 damage."])).toEqual([
      { name: "易伤", text: "接下来 X 回合内，从攻击牌受到的伤害增加 50%。" },
    ]);
    // a definition is always one line, whatever the corpus put in it
    expect(glossary(["Gain 5 $Regeneration."])[0]!.text).not.toContain("\n");
    // orbs.json
    expect(glossary(["$Channel 1 $Lightning."])[1]!.text).toContain("对随机一名敌人造成 3 点伤害");
    // stances.json
    expect(glossary(["Enter $Wrath."])).toEqual([
      { name: "愤怒", text: "一种姿态。造成双倍伤害。受到双倍伤害。" },
    ]);
  });
  test("the upgrade branch decides which keywords a card names", () => {
    // After Image only gains Innate when upgraded
    expect(cardGlossary("AFTER_IMAGE", 0).map((k) => k.name)).toEqual([]);
    expect(cardGlossary("AFTER_IMAGE", 1).map((k) => k.name)).toEqual(["固有"]);
    expect(relicGlossary("BLUE_CANDLE").map((k) => k.name)).toEqual(["无法打出", "消耗"]);
  });
  test("every defined keyword is renderable and says something", () => {
    for (const k of glossary(["$Exhaust $Ethereal $Innate $Retain $Scry $Evoke"])) {
      expect(k.text.length).toBeGreaterThan(0);
      // 汉化后释义为中文：不变量改为"可渲染"（无 "?" 替换残留、无控制字符，
      // 宽度按列计算），不再要求每个 code unit < 0x80。
      expect(k.text).not.toContain("?");
      expect(visibleWidth(k.text)).toBeGreaterThan(0);
      for (const ch of k.text) {
        const code = ch.codePointAt(0)!;
        expect(code).toBeGreaterThanOrEqual(0x20);
        expect(code).not.toBe(0x7f);
      }
    }
  });
});

describe("powerText", () => {
  test("resolves a real power and substitutes the amount for X", () => {
    const t = powerText("ACCURACY", 4);
    expect(t).toBe("小刀额外造成 4 点伤害。");
    expect(powerText("ACCURACY")).toContain("X");
    expect(powerText("NOT_A_POWER")).toBe("");
  });
  test("Duplication uses the singular line at one charge and counts more", () => {
    expect(powerText("DUPLICATION")).toBe("本回合你的下 X 张牌被打出两次。");
    expect(powerText("DUPLICATION", 1)).toBe("本回合你的下一张牌被打出两次。");
    expect(powerText("DUPLICATION", 2)).toBe("本回合你的下 2 张牌被打出两次。");
  });
  test("Slow describes the per-card increase without a stray formula", () => {
    expect(powerText("SLOW")).toBe("每当你打出一张牌，目标在本回合内从攻击牌受到的伤害增加 10%。");
    expect(powerText("SLOW", 3)).toBe("每当你打出一张牌，目标在本回合内从攻击牌受到的伤害增加 10%。");
  });
});

describe("cardRulesText still resolves through the shared module", () => {
  test("strike", () => {
    expect(cardRulesText("STRIKE_RED", 0)).toBe("造成 6 点伤害。");
    expect(cardRulesText("STRIKE_RED", 1)).toBe("造成 9 点伤害。");
  });
});

describe("card wording matches the terms printed in its glossary", () => {
  test("Blasphemy uses the Divinity stance name and its attack-only wording", () => {
    expect(cardRulesText("BLASPHEMY", 0)).toBe("进入神格。在下回合死亡。消耗");
    expect(cardRulesText("BLASPHEMY", 1)).toBe("保留。进入神格。在下回合死亡。消耗");
    expect(cardGlossary("BLASPHEMY", 0).map((k) => k.name)).toEqual(["神格", "消耗"]);
    expect(cardGlossary("BLASPHEMY", 1).map((k) => k.name)).toEqual(["保留", "神格", "消耗"]);
    expect(cardGlossary("BLASPHEMY", 0)[0]).toEqual({
      name: "神格",
      text: "一种姿态。你的攻击造成三倍伤害。进入时获得 3 点能量。在你的下个回合开始时退出该姿态。",
    });
  });

  test("Brilliance counts Mantra rather than Focus", () => {
    expect(cardRulesText("BRILLIANCE", 0)).toBe("造成 12 点伤害。额外造成本场战斗中获得的真言总层数的伤害。");
    expect(cardRulesText("BRILLIANCE", 1)).toBe("造成 16 点伤害。额外造成本场战斗中获得的真言总层数的伤害。");
    expect(cardGlossary("BRILLIANCE", 1).map((k) => k.name)).toEqual(["真言"]);
    expect(cardGlossary("BRILLIANCE", 1)[0]!.text).toBe("当你获得 10 层真言时，进入神格。");
  });

  test("Deva Form says what increases each turn", () => {
    expect(cardRulesText("DEVA_FORM", 0)).toBe(
      "虚无。\n你的回合开始时，获得 [E]\n此后每回合多获得 1 点能量。",
    );
    expect(cardRulesText("DEVA_FORM", 1)).toBe(
      "你的回合开始时，获得 [E]\n此后每回合多获得 1 点能量。",
    );
    expect(cardGlossary("DEVA_FORM", 0).map((k) => k.name)).toEqual(["虚无"]);
    expect(cardGlossary("DEVA_FORM", 1)).toEqual([]);
  });

  test("Buffer describes preventing HP loss in plain Chinese", () => {
    expect(cardRulesText("BUFFER", 0)).toBe("阻止下一次你受到的生命值损伤。");
    expect(cardRulesText("BUFFER", 1)).toBe("阻止接下来的 2 次你受到的生命值损伤。");
    expect(cardRulesText("BUFFER", 0)).not.toContain("你会失去生命");
  });

  test("Wraith Form uses Intangible for both the card text and the glossary", () => {
    expect(cardRulesText("WRAITH_FORM", 0)).toBe("获得 2 点无实体。\n你的回合结束时，失去 1 点敏捷。");
    expect(cardRulesText("WRAITH_FORM", 1)).toBe("获得 3 点无实体。\n你的回合结束时，失去 1 点敏捷。");
    expect(cardGlossary("WRAITH_FORM", 0).map((k) => k.name)).toEqual(["无实体", "敏捷"]);
    expect(cardGlossary("WRAITH_FORM", 1).map((k) => k.name)).toEqual(["无实体", "敏捷"]);
  });
});

describe("discovery potion wording follows the selected potency", () => {
  const kinds: Record<string, string> = {
    ATTACK_POTION: "攻击牌",
    SKILL_POTION: "技能牌",
    POWER_POTION: "能力牌",
    COLORLESS_POTION: "无色牌",
  };
  for (const [id, kind] of Object.entries(kinds)) {
    test(id, () => {
      expect(potionText(id)).toBe(`从 3 张随机${kind}中选择 1 张，将其加入你的手牌。这张牌在本回合耗能变为 0。`);
      expect(potionText(id, true)).toBe(
        `从 3 张随机${kind}中选择 1 张，将其加入你的手牌 2 次。这两张牌在本回合耗能变为 0。`,
      );
    });
  }
  test("no potion leaks unresolved markup", () => {
    for (const p of potionsCorpus) {
      for (const doubled of [false, true]) {
        expect(potionText(p.id, doubled)).not.toMatch(/[\[\]{}|$@]/);
      }
    }
  });
});
