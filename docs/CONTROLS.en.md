[简体中文](CONTROLS.md) | English

# Playing

Keys, the fluid layout, and where your run is kept.

## Keys

Number keys select, letters act.

| key | does |
| --- | --- |
| `1`-`0` | pick the numbered thing: a card, a reward, a shop item, a path |
| `Enter` | activate whatever the cursor is on |
| `Esc` | clear the cursor, or close the top overlay |
| `Tab` / `Shift-Tab` | move the hover cursor forward and back |
| arrows | move the hover cursor; on the map, scroll and change path |
| `e` | end turn |
| `i` | inspect what the cursor is on, in full; while choosing a card, inspect the current or first offered card |
| `j` / `k` | while inspecting, step to the next and previous thing; all four arrows work too |
| `l` | combat log |
| `m` | the act map, read-only, from anywhere in a run |
| `d` / `r` / `p` | deck, relics, potions |
| `w` / `x` / `z` | draw, discard and exhaust piles |
| `n` / `b` | next and previous page, on any list that has more than one |
| `n` / `c` | new run, continue (on the menu) |
| `a` / `A` | ascension up and down (on the menu); `+` and `-` also work |
| `s` | edit the seed (on the menu); status effects (in combat) |
| `t` | open the compendium (on the main menu) |
| `S` | settings, from the menu or from anywhere in a run |
| `q` | quit: instant on the menu, `[y]`/`[n]` confirmation mid-run |
| `Ctrl+C` | quit immediately from anywhere, still safely |

Every screen prints its own key hints along the bottom row, so this table is a
reference rather than something to memorize.

`p` always opens the potion list, even when the current screen has several
pages; press `b` to go back to the previous page of a paged list.

The hover cursor is read-only: moving it never commits anything. Whatever it
points at is explained in the INFO panel at the bottom. On menus and lists the
cursor doubles as the selection, so `Enter` activates it and `Esc` clears it.

## Vim keys

Off by default. `S` opens settings from the menu or from anywhere in a run, and
`Enter` or `[1]` flips them. The answer is kept in `prefs.json`, so it survives
quitting.

With them on, `h` `j` `k` `l` are the arrow keys on every screen: they move the
hover cursor, choose between paths on the map, and step through an inspected
collection. Exactly one thing has to move out of the way, the combat log, which
answers to `L` instead. Every other letter keeps its job: `e` end turn, `i`
inspect, `s` status effects, `d` `r` `p` deck, relics and potions, `w` `x` `z`
piles.

Two things deliberately do not change. `j` and `k` already stepped through
inspected cards and scrolled the map, so they mean the same thing either way.
And typing a seed is still typing, so `s` then `hjkl` spells HJKL.

Whichever way the setting sits, the hint line along the bottom prints the keys
that are actually live, so a fight reads `[L] 日志` under vim bindings and
`[l] 日志` without them.

![The settings overlay with vim keys switched on](shots/settings.svg)

`m` opens the act map over whatever room you are standing in: a shop, a
campfire, a fight. It is read-only, so it answers "what is coming" without
letting you leave the room you are in. `up`/`down` scroll it, `Esc` or `m`
again puts it away.

## Nothing is hidden from you

`i` opens whatever the cursor is on at full size: any card, any relic, any
potion, from any screen. The merchant's stock, a card in your draw pile, a
reward you have not taken, a card the smith is about to upgrade, the relics you
are already carrying. Card boxes are narrow and the INFO panel is short, so both
cut long text; `i` is the copy that never does.
`i` also works while a card is being chosen: Attack Potion, Skill Potion,
Survivor, Discovery, Foreign Influence and The Library all let you read a
candidate's full rules before deciding. Inside the inspector, the up / down /
left / right arrows (or `j` / `k`) step through the candidates, and `Esc`
returns to the original list without committing the choice. Rows that are not
cards, such as Skip, do not open an inspector.

![The Blue Candle inspected: full rules text plus what Unplayable and Exhaust mean](shots/inspect.svg)

A card shows both of its states side by side, captioned: unupgraded on the left,
upgraded on the right, the one you are actually holding in full color and the
other dim. So the smith, the merchant and every card reward answer "what does
the `+` buy me" before you spend anything.

It also explains itself. Under the rules text, every keyword the item names gets
a one-line definition, so you do not have to already know what Vulnerable,
Plated Armor or Evoke do. `j` and `k` walk the rest of the collection without
closing the box, and `Enter` still does the obvious thing: play the card, take
the reward, buy the item, drink the potion. `Esc` puts you back exactly where
you were, list and page intact.

In a fight, `s` opens the status viewer. It has three layers. The first lists
your hero and every living enemy with life, Block and how many status effects
each one carries. Pick an actor with a number or `Enter`; the second layer
lists that actor's status effects, each with its stack count and whether it is
a buff or a debuff. Pick one and the third layer prints its full rule text,
filling in the stack count you are actually looking at. Relic modifiers show
up there too: Paper Phrog's Vulnerable reads 75% instead of 50%, Odd Mushroom
turns your own Vulnerable into 25%, and Paper Krane makes Weak on enemies cost
them 40%. `n` and `b` page any list, the arrows move the cursor, and `Esc`
steps back one layer at a time.

## Compendium

Press `t` on the main menu, or move the cursor to the compendium entry and
press `Enter`, to open it. The first layer has ten independent categories:
red cards, green cards, blue cards, purple cards, colorless cards, status
cards, curses, potions, relics and effects. Choose a category with a number or
the arrow keys and press `Enter` to open its list. In a list, `n` / `b` turn
pages, the arrow keys move the cursor, `Enter` opens the details and `Esc`
steps back one layer at a time. On a detail page, the up / down / left / right
arrows move to the previous or next entry in the same category and wrap at both
ends; `Esc` returns to the list with the cursor on the entry you last viewed.
Card details name the type and rarity;
upgradable cards show the base and upgraded versions side by side, while
status cards and curses show their single printed form. Relics, potions and
effects also list the keywords used by their rules.

The compendium never reads the current run. Effect text always uses the
relic-free baseline and leaves variables such as `X` in place. Three markers
used only inside the engine never appear in monster panels, combat status
lists or the compendium.

## The layout is fluid

The game uses every column and row you give it, and degrades in steps rather
than clipping.

**At 80x24**, the minimum, every screen compacts to dense one-liners. Nothing
important is dropped, it just gets terser.

![The same combat at 80x24, compacted to dense one-liners](shots/combat-80x24.svg)

**At 120x36 and up**, enemy panels, card-shaped boxes, scene art and the bottom
INFO panel appear, and every monster and your hero are drawn as ASCII portraits
inside their panels, each creature tinted with the average color of its own
sprite.

![Combat: the Ironclad against a red and a green Louse, five cards in hand](shots/combat.svg)

**At 132x45**, a crowded room still gives all five monsters a full portrait, and
the cards in hand grow taller.

![Five Louses at 132x45, each with a full ASCII portrait](shots/crowd.svg)

Resizing mid-run is fine. The frame is recomputed from the terminal's current
size on every repaint, and the layout math is clamped at every size, so there is
no size that breaks it.

## Reading a fight

Cards print what they will really do, not what they were printed with. The last
row of every card box carries the live number: for example `5 格` on a Defend
and `6 伤` on a Strike. It goes green when a power raised it and red when Weak
or Frail cut it, so a bad turn is visible before you commit to it. Aiming a card
prices every enemy in the targeting strip
(`为 打击 选择目标: >[1] 红虱虫 (6)`), which is where Vulnerable shows up.

Between the enemies and your panel, one line says how the turn ends:

```
受击 18    格挡 0    净 -18
```

That is every living attacker's damage added up against the block you are
holding, in one place, because they used to sit at opposite ends of the screen.

When space allows, the header prints full potion names
(`药水 火焰药水 不死药 格挡药水`); on narrow screens they shorten to one
character each. The potion strip marks held potions with tags such as
`[火] [不] [格]`. The log names the card that was played, including ones you
did not choose: `破灭 打出 燔祭`.

## Screens

**The map** scrolls, remembers where you have been, and carries a legend for
every glyph.

![The Act 1 map with a burning elite, a legend, and three reachable paths](shots/map.svg)

**The merchant** pages through cards, relics, potions and card removal, with
prices and what you cannot yet afford.

![The shop, showing seven cards for sale with prices, three relics, three potions and card removal](shots/shop.svg)

**Match and Keep!** lays the twelve cards out as twelve rows inside one
fixed-width outer frame. With the cursor on either of the first ten rows,
`1`-`9` and `0` flip rows 1-10; on either of the last two rows, `1` and `2`
flip rows 11-12. Rows outside the current number set read `[.]`. The arrow
keys or `Tab` move the cursor, and `Enter` flips the row. When two cards match,
the board dims, the cursor jumps to a card reward
below it, and `1` or `Enter` takes the card; when they differ, `1` or `Enter`
continues. If any attempts remain, the cursor returns to the first unmatched
row. The number of attempts left is the last line of the event description. At
short terminal heights the progress and attempts lines share a row, so the
card reward below still shows its full rules.

## Saves

The run is written to `~/.slay-the-cli/save.json` after **every action**, so
quitting is always safe: `q` and Ctrl+C both exit cleanly, and `c` on the menu
resumes exactly where you left off. There is no save slot to manage and no
confirmation to sit through.

`prefs.json` beside it remembers your last character, seed, ascension, color
setting, theme and whether vim keys are on, so the menu comes back the way you
left it.

The top bar, map legend and end screen show the seed text you entered when
starting the run, keeping its case and underscores instead of rewriting it as
a different code. Continuing a save keeps that text; climbing again appends
`-2`, `-3` to it. Older saves that never stored the original input keep
showing their encoded seed.

`SLAY_DIR` moves both files elsewhere. See
[INSTALL.md](INSTALL.en.md#where-things-live) for the full layout, and its
[troubleshooting section](INSTALL.en.md#troubleshooting) if a run seems to have
gone missing.

## Color

Color is on by default and uses xterm-256. `--no-color` or `NO_COLOR=1` gives
plain output, which is also what you get when the output is not a terminal.
Every frame is made of printable ASCII and Chinese characters; ANSI color is
only styling layered on top, so the game is readable either way.

Color carries meaning rather than decoration. Map nodes wear their room: green
rest, blue merchant, gold treasure, red elite, purple unknown, and bold for the
rooms you can actually walk to. Cards wear their type: red attacks, green
skills, blue powers. Nothing depends on it, and the legend spells out every
glyph anyway.
