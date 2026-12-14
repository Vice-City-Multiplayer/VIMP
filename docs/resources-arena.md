# Arena resource

`examples/resources/arena` is a server-side scripted PvP resource (see [scripting.md](scripting.md)) with two modes:
`deathmatch` and `teams` (capture points). Copy the folder into the server's `resources/` directory and start the
server. Players use `/arena join`, `/arena leave` and `/arena top`.

## The coordinates are placeholders

Spawns, capture points and the safe zone in `config.json` are made up around the server spawn
(`[-2406.41, -5684.52, 3.02]`). Nobody checked them in game. **The server owner has to adjust them in game** (stand
there, read `/pos`, edit `config.json`, `restart arena`).

## Choosing the mode

`"mode": "deathmatch"` or `"mode": "teams"` in `config.json`; restart the resource to switch. If `teams` is selected but
the config is incomplete (needs two teams with spawns and at least one point) the resource logs it and falls back to
deathmatch.

### deathmatch

Random spawn (of three random candidates the one furthest from living players), `killsToWin` kills end the round.
Winners are announced, `win` money and XP are paid, and after `roundEndMs` everyone respawns with zeroed scores.

### teams

Two teams, assigned on join to the smaller team (random on a tie and equal score). Whenever the teams differ by two
or more, the last joined player of the bigger team is moved over. A point is captured by standing inside its radius
with no player of the other team inside (dead players do not count):

- an uncontested enemy presence fills the capture bar over `captureMs`; the point then belongs to that team;
- contested points freeze; a point nobody stands on, or whose owner defends it, loses capture progress;
- every `scoreTickMs` each team gets `pointsPerTick` per point it owns; scoring needs at least two players;
- the first team to `winScore` wins; its members get `win` money and XP.

## Combat rules

- Spawn protection: `spawnProtectionMs` after every spawn.
- Safe zones (`safeZones[]`, each `{ name, pos, radius }`): nobody takes damage if the victim or the attacker is inside.
- Teams: no friendly fire.

### API gap: damage cannot be cancelled

`playerHit` is delivered to scripts as non-cancellable (`cancellable: false` in `scripting/services/snapshot.ts`). The
event arrives after the damage is applied. So blocked hits are undone: `victim.setHealth(100)` (it restores to full
health, not to the health before the hit). A killing blow cannot be prevented either. In that case the death is
voided: no kill, no death count, no reward, and the player is respawned after `respawnMs`. A cancellable hit event
would remove both workarounds. The server core was not changed.

## HUD, toasts, rewards

`player.ui` shows the scoreboard (kills to win and the leader, or team scores and point owners with capture
progress) and your own line (team, kills, deaths, streak, `[protected]`). Elements are cached and only resent on
change, redrawn every `hudMs`. Toasts: kills, captures, new rounds. Chat: kill streaks (`streaks` in `config.json`,
e.g. `3: "is on a killing spree"`) and ended streaks.

Events emitted for other resources:

```js
vimp.emit('economy:add', name, amount, xp); // kill: rewards.kill + rewards.streakBonus per streak step, and rewards.killXp
vimp.emit('economy:add', name, rewards.win, rewards.winXp); // winners
vimp.emit('arena:team', name, 'red');       // team id on join or when moved (teams mode)
vimp.emit('arena:team', name, null);        // the player left the arena
```

`arena:team` is only emitted in teams mode.

## Top list

`/arena top` shows the 10 players with the most kills (`kills / deaths / wins`). Stats are stored by name in
`vimp.storage` (`data/arena.json`, key `stats`, at most 200 players), saved every 5 s when changed, at the end of a
round, on leave and when the resource stops.

## config.json

| Key | Meaning |
|---|---|
| `mode`, `weapon`, `ammo`, `respawnMs`, `spawnProtectionMs`, `roundEndMs`, `hudMs` | general; `weapon` is a hex hash |
| `exit` | optional `[x, y, z]` a player is teleported to on `/arena leave` (or `null`) |
| `rewards` | `kill`, `killXp`, `streakBonus`, `win`, `winXp` |
| `streaks` | kill count to announcement text |
| `safeZones[]` | `{ name, pos, radius }` |
| `deathmatch` | `killsToWin`, `spawns[]` |
| `teams` | `winScore`, `scoreTickMs`, `pointsPerTick`, `captureMs`, `teams[]` of `{ id, name, color, spawns[] }` (exactly two), `points[]` of `{ name, pos, radius }` |

## Cost per tick

A tick reads the player list once, tests each living member against each point and each safe zone is only tested in
hit and death events. With a handful of players and points it is a few hundred arithmetic operations and no API call
except the HUD redraw every `hudMs` (only changed elements) and the toasts.

## Limits and unverified

- Not run in the real game.
- Player health in `playerHit` is not used for anything but the event, so healing always goes to 100.
- A player who dies in a safe zone or while protected is respawned but loses nothing and the killer gains nothing.
- Stats are by player name: a renamed player starts again.
- Tests: `packages/apps/server/src/modules/scripting/tests/raceArena.test.ts`.
