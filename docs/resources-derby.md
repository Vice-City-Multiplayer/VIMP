# Resource: derby (Destruction Derby)

`examples/resources/derby` is a self-contained gamemode: run it as the only gamemode on a dedicated server. Copy the
folder into the server's `resources/` directory.

## Round flow

1. **Waiting**: fewer than `minPlayers` (2) players. Everyone sees `Waiting for players 1/2`; a lone player is told the
   mode needs at least two players and that the round starts by itself.
2. **Lobby**: with enough players a `lobbyMs` timer runs (it resets if players drop below the minimum).
3. **Countdown** (`countdownMs`, 5 s): every player gets the same car (`vehicle`) on a ring of spawn points around
   `center`, facing the middle, and is frozen. One toast per second. If players leave and fewer than `minPlayers`
   remain, the round is cancelled and everybody is unfrozen.
4. **Round**: a player is eliminated when
   - the vehicle's `engineHealth` or `bodyHealth` (`player.vehicle`, permille, see [vehicles.md](vehicles.md)) reaches 0,
   - they are out of any vehicle for more than `outOfVehicleMs` (a warning toast shows when the clock starts; the first
     `graceMs` of the round do not count, so a slow car spawn does not eliminate anybody),
   - they are further than `arenaRadius` metres (XY) from `center`,
   - they die or leave the server.

   The last survivor wins. `roundMaxMs` ends the round without a winner.
5. **Results**: winner toast and chat line, wins counter and rewards, then `resultsMs` later the mode goes back to
   waiting and, with enough players, starts the next round on its own.

## HUD

Top bar with the phase (`Derby starts in 7`, `GO in 3`, `Survivors: 4   212s`), the survivors list on the right (up to
8 names) and `Derby wins: N` at the bottom left. The HUD is redrawn only when its text changes.

## Storage and economy

`vimp.storage` key `wins` holds `{ [playerName]: wins }`. Rewards use the shared event contract and are silently
ignored when no economy resource runs:

```js
vimp.emit('economy:add', name, amount, xp);
```

`reward.winner` and `reward.participant` are `[amount, xp]` pairs.

## config.json

| Key | Default | Meaning |
|---|---|---|
| `vehicle` | `18f25ac7` | vehicle model hash given to everyone (placeholder, see below) |
| `center` | `[-2406.41, -5684.52, 3.02]` | arena centre |
| `ringRadius` | 45 | radius of the spawn ring |
| `arenaRadius` | 90 | elimination distance from the centre |
| `minPlayers` | 2 | players needed |
| `lobbyMs`, `countdownMs`, `graceMs`, `outOfVehicleMs`, `roundMaxMs`, `resultsMs` | see file | timings in ms |
| `reward` | see file | `{ winner: [amount, xp], participant: [amount, xp] }` |

The coordinates sit around the server spawn and the model hash is a placeholder: **the owner must adjust `center`,
the radii and `vehicle` in game** (stand in the middle of your arena with `/pos`, then edit the file and
`restart derby`).

## Commands

`/derby` prints the phase and your wins.

## Tests

`packages/apps/server/src/modules/scripting/tests/derby.test.ts` drives the state machine with `FakeHost` and fast
timings: lone player, countdown freeze and ring, elimination by engine health, leaving the car and the arena, a player
leaving mid round, auto next round, countdown cancellation.
