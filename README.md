# Krampus Protocol

[Play the game on GitHub Pages](https://dbbaskette.github.io/ElfTerminator/)

The shelf elves have gone rogue and they want the presents. Pilot a clockwork Krampus around a Christmas living room, tag the elves before they escape, and keep at least one present under the tree.

## How it plays

Elves drop down the chimney and slip in through three little doors. Each one grabs a present and runs for an exit. Tag an elf and it bursts into stuffing and drops what it was carrying. Run over the dropped present to send it home. When the last present leaves the room, the run is over.

Quick tags build a combo that multiplies your score up to ×8. The combo timer only runs while there are elves in the room, so a combo carries from one wave to the next, but the higher the multiplier, the less time you have to keep it alive. At ×5 Krampus goes on a rampage and fires and moves faster until the combo drops.

Air shots, long shots, saves, shattered frozen elves and multi-tags all pay a bonus. Stopping a thief on the doorstep is a clutch save, with a bigger bonus and a beat of slow motion.

### Modes

| Mode | What it is |
| --- | --- |
| Heist Night | Endless waves. Pick one of three upgrades after each wave. Jingles, the head of mischief, turns up every fifth wave. Clear wave 10 to save Christmas, then see how long you last in overtime. |
| Jingle Blitz | A 90-second score attack with a repeater. Every stolen present costs five seconds. |

Each mode keeps its own top five scores and awards a rank from Lump of Coal to Krampus Legend. Every run also deals three bounties from a pool of twelve. The results screen has a Share score button that copies a summary to the clipboard.

The Difficulty button on the menu switches between Cozy (slower elves), Classic and Naughty (faster elves that are worth more).

### Wave twists

From wave 3 of Heist Night, a wave may come with a twist. Twisted waves pay an extra clear bonus.

| Twist | What changes |
| --- | --- |
| Lights Out | The lamps go dark. The fire, the fairy lights and the elves' glowing suits are all you get. |
| Sugar Rush | Faster elves, and every tag is worth half again. |
| Conga Line | Every elf piles in through the same door, quickly. |
| Trampoline Night | Every elf bounces. Air shots all round. |
| Gold Rush | Three golden elves are on the loose. |

### The elves

| Elf | Trouble |
| --- | --- |
| Thief (red) | Grabs a present and runs. |
| Snowballer (blue) | Climbs the furniture and lobs snowballs. A hit slows you and frosts the screen. |
| Scout (green) | Fast, and bounds through the air. |
| Foreman (purple) | Big, slow, and takes three hits. |
| Jingles | The boss. Hops between the mantel and the furniture, throws snowballs in threes, and takes a full health bar to stuff. |
| Golden elf | Steals nothing. It dashes around the room for a few seconds and then leaves. Catch it for 500 points and two power-ups. |

### Your kit

- **Peppermint blaster**: unlimited ammo, reloads on its own.
- **Snowburst**, **Jingle repeater** and **Yule Log launcher**: pick them up from the glowing pads. The pads restock.
- **Dash**: a short burst of speed that headbutts any elf in the way. Dash out of a snowball's landing ring at the last moment to earn a frost blast.
- **Power-ups**: elves sometimes drop cocoa rush, double points, a frost blast or a bell blast that stuns the whole room.
- **Pip the dog** fetches a parcel now and then. Grab it for a frost blast. In the first ten waves of Heist Night he also brings back a stolen present.
- Fire a Yule log into the Christmas tree for the tree lighting ceremony and 500 points.

## Controls

| Action | Keyboard and mouse |
| --- | --- |
| Move and strafe | W A S D |
| Aim | Mouse, or arrow keys |
| Fire | Click, Space, F or Enter (hold to keep firing) |
| Dash and headbutt | Shift or right click |
| Switch blaster | Q / E, 1–4 or the mouse wheel |
| Reload | R |
| Pause | Esc or P |
| Pick an upgrade | 1 / 2 / 3 or click |

Click the room to capture the mouse. Without mouse capture the view follows the cursor toward the screen edges.

A gamepad works too: left stick moves, right stick aims, RT fires, A, B or LT dashes, the bumpers switch blaster, X reloads and Start pauses. Pick upgrades with X, Y and B.

On a touchscreen, the left pad moves and strafes, dragging the room aims, and tapping an elf shoots it. Hold FIRE and drag for sustained fire. Auto-fire is on by default and can be turned off in Settings.

Settings also cover music and effects volume, aim sensitivity, inverted aim, screen shake and graphics quality. Auto quality steps down by itself if the frame rate drops.

## Running it locally

Open `index.html` in a WebGL 2 browser. There is no build step. The game bundles Three.js, the holiday score and its textures, and GitHub Pages serves the root of the `main` branch.

Run the tests with Node 18 or newer:

```
node --test tests/*.cjs
```

Adding `?playtest` to the URL exposes `window.__kp`, a hook for stepping the simulation and driving it from a script.

## Code map

| File | Role |
| --- | --- |
| `rules.js` | Waves, elf stats, perks, bounties, combo and ranks. Pure and tested. |
| `nav.js` | Grid pathfinding for the elves. Pure and tested. |
| `game.js` | The run loop, input, shooting, scoring, HUD and menus. |
| `elves.js` | Presents and the elf squad's behaviour, including the boss. |
| `world.js` | The room, lighting, Krampus, pickups and the tree show. |
| `doll.js` | The sculpted boss doll and the lightweight minion elves. |
| `post.js` | HDR bloom, film grade, frost and flash overlays. |
| `fx.js` | Pooled stuffing, confetti, sparks and shockwave rings. |
| `audio.js` | Synthesised sound effects with stereo placement, plus the music transport. |
| `snowballs.js`, `family-dog.js`, `touch-controls.js` | Snowball arcs, Pip, and the touch pad. |
