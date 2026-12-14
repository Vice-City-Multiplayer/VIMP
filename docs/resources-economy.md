# Economy resource

`examples/resources/economy` keeps money, xp and a level for every player and exposes them to the other resources
(`shop`, `events`, race, arena) through custom events. It is a server script only: nothing is sent to clients except
the UI elements it draws.

## What it stores

Records are keyed by the player name (the name the server gave, so `ana#2` is a different record from `Ana`) and kept
in `vimp.storage` under `p:<name>` as `{ money, xp }`, in `data/economy.json`. The level is never stored: it is derived
from the xp.

- Level `L` needs `xpBase * (L - 1)^2` xp in total (`xpBase` 100: level 2 at 100 xp, level 3 at 400, level 4 at 900),
  capped at `maxLevel`.
- Money is a whole number up to 10^12, xp up to 10^9. Fractions are rounded down, negative or non-numeric amounts are
  ignored.
- Writes are debounced (`saveDelayMs`, 3 s): a change marks the record dirty and one timer saves every dirty record.
  A record is saved at once when its player leaves, and everything is saved when the resource stops.
- Storage is limited to 1 MB per resource. At about 60 bytes a record, `maxRecords` (8000) stays well below that. When
  the limit is reached the offline record with the least money plus xp is dropped to make room for a new player.

## Events

Other resources talk to it with `vimp.emit`. Arguments must be JSON values.

| Event | Direction | Arguments |
| --- | --- | --- |
| `economy:add` | in | `name, amount, xp`: credits money and xp to a known player (online or not). `amount` and `xp` may be 0 but not both. Used by race, arena and events. |
| `economy:spend` | in | `requestId, name, amount`: tries to charge `amount` (a positive integer). |
| `economy:spent` | out | `requestId, name`: the charge was made. |
| `economy:denied` | out | `requestId, name`: unknown player, bad amount or not enough money. Nothing was charged. |
| `economy:balance` | out | `name, money, level`: after every change, and when a player joins. |
| `arena:team` | in | `name, team`: the faction label shown in `/board`. An empty `team` or `null` clears it. Labels are cut at 16 characters. |

### No double charge

Every `economy:spend` carries a `requestId`. The first answer to an id is remembered (the last 1000 ids): a repeated
request with the same name and amount gets the same answer again and is never charged twice, and the same id with
other data is denied. A requester must therefore use a fresh id for each purchase and ignore a repeated answer. Events
are delivered to every resource, so check the id of each `spent` and `denied` you receive.

## Commands

| Command | Does |
| --- | --- |
| `/money` | your money, xp, level and the xp missing for the next level |
| `/pay <player> <amount>` | moves money to a player who is online. Refused for yourself, zero or negative amounts, more than you have |
| `/top` | the richest `topCount` players, offline ones included |
| `/board` | toggles a table of the online players: name, money, level and faction, richest first |

## HUD and board

The HUD (top left) is four elements, `eco.back`, `eco.money`, `eco.level` and `eco.xp` (a bar with the progress to the
next level), redrawn on each change. A level up also shows a toast.

`/board` is an overlay built from `rect` and `text` elements (ids start with `eco.b.`) and refreshed every
`boardRefreshMs` for the players who have it open, at most `boardRows` rows. It exists because **the native Shift list
(the player list of the game) is drawn by the client and a server script cannot add columns to it**, so money, level
and faction cannot appear there. Server UI elements are limited to 64 per player, which is why the board is capped.

## Configuration (`config.json`)

| Key | Default | Meaning |
| --- | --- | --- |
| `currency` | `$` | prefix of amounts |
| `startMoney` | 500 | money of a new player |
| `xpBase` | 100 | xp curve, see above |
| `maxLevel` | 100 | level cap |
| `saveDelayMs` | 3000 | debounce of storage writes |
| `topCount` | 5 | lines of `/top` (1..10) |
| `boardRows` | 8 | rows of `/board` (1..10) |
| `boardRefreshMs` | 2000 | refresh of open boards |
| `maxRecords` | 8000 | player records kept |

## Tests

`packages/apps/server/src/modules/scripting/tests/economy.test.ts` runs the resource in the scripting test harness
with `FakeHost` (balance and level math, spend and replay, `/pay`, `/top`, saving and reloading, HUD and board).
