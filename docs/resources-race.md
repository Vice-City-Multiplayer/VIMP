# Race resource

`examples/resources/race` is a server-side scripted resource (see [scripting.md](scripting.md)) for checkpoint races:
a lobby, a 5-4-3-2-1 countdown, a HUD, finish table, best times per track and prizes. Copy the folder into the
server's `resources/` directory and start the server.

## The tracks are placeholders

The shipped tracks (`Ocean Loop`, `Downtown Sprint`) use coordinates picked around the server spawn
(`[-2406.41, -5684.52, 3.02]`). They were never driven in game: nobody has checked that the grid is on the road, that
the checkpoints are reachable, or that the Z values are on the ground. The vehicle models (`18f25ac7`, `c1e908d2`) are
joaat hashes of classic model names and may not exist in the game. **The server owner has to adjust every track in
game**: stand where a checkpoint should be, read `/pos`, and write the numbers into `config.json`. Then
`restart race` in the server console.

## Flow

1. `/race join [track]` opens a lobby (the first joiner picks the track, default the first one) or joins the open one.
2. The race starts when the grid is full (`maxPlayers` or the number of grid slots), `lobbyMs` after `minPlayers` have
   joined, or at once with `/race start` from anyone in the lobby.
3. Everyone is teleported to a grid slot, gets the track's vehicle (`player.spawnVehicle`) and is frozen
   (`player.freeze`). Toasts show `5`, `4`, `3`, `2`, `1`, then `GO!` and everyone is unfrozen.
4. Checkpoints are passed in order by getting within `radius` of the next one (checked in the `tick` event, one
   checkpoint per tick per player). The last checkpoint is the line: after `laps` laps the racer finishes.
5. Racers finishing first, second and third get the configured prize. When all have finished (or left), or
   `finishTimeoutMs` after the first finish, the results are posted in chat and unfinished racers are listed as DNF.

Commands: `/race join [track]`, `/race leave`, `/race start`, `/race top [track]` (top 10), `/race tracks`.

HUD (`player.ui`): the next checkpoint number and distance, lap, position and elapsed time, redrawn every `hudMs`;
unchanged elements are not resent.

## Leaving, dying, disconnecting

- `/race leave` or a disconnect removes the racer. In the countdown they are unfrozen. If nobody is left the race is
  reset; if only finished racers are left the results are posted.
- A death (`playerDeath`) revives the racer after `respawnMs` at the previous checkpoint (the grid slot before the
  first one) and spawns a new vehicle there. No heading is passed for checkpoints (see limits).

## Prizes and storage

On finish, with `place` 1 to 3 and at least `minPlayersForPrize` racers at the start (so a solo run pays nothing):

```js
vimp.emit('economy:add', player.name, amount, xp);
```

`prizes` in `config.json` is `[{ "amount": 5000, "xp": 300 }, ...]` for 1st, 2nd and 3rd. The `race` resource does not
know the economy resource; any resource that listens for `economy:add` handles it.

Best times are kept in `vimp.storage` (`data/race.json`) under `best:<track name>` as `[{ name, ms }]`, one entry per
player (their best), the 10 fastest. Times are stored by player name.

## config.json

| Key | Default | Meaning |
|---|---|---|
| `minPlayers`, `maxPlayers` | 2, 8 | start timer threshold, lobby size (also capped by the grid) |
| `lobbyMs` | 20000 | wait after `minPlayers` joined |
| `countdownFrom`, `countdownStepMs` | 5, 1000 | countdown length and step |
| `respawnMs` | 2500 | delay before a dead racer is revived |
| `finishTimeoutMs` | 90000 | time the others get after the first finish |
| `maxRaceMs` | 900000 | hard limit of a race |
| `hudMs` | 250 | HUD redraw interval |
| `minPlayersForPrize` | 2 | racers needed at the start for prizes |
| `prizes` | see file | `{ amount, xp }` for 1st, 2nd, 3rd |
| `tracks[]` | | `name` (at most 60 characters), `vehicle` (hex model), `laps`, `grid[]` of `{ pos, heading }`, `checkpoints[]` of `{ pos, radius }` |

An invalid track is logged and ignored.

## Cost per tick

A tick reads the player list once and compares each racer with one checkpoint. The HUD is redrawn every `hudMs` and a
cache skips elements that did not change, so the resource stays far below the 2000 API calls per second budget.

## Limits and unverified

- Not run in the real game. Heading semantics for `spawnVehicle` and `teleport` are passed through as given.
- `freeze` freezes the player; whether a frozen player in a freshly spawned vehicle holds the car still is unverified.
- Spawned vehicles are the player's own (`player.spawnVehicle`), not entities: the script cannot remove them at the
  end of the race.
- The checkpoint test is a 3D distance, so a wrong Z in the config can make a checkpoint unreachable.
- Checkpoints are not drawn in the world (the UI has no world markers); only the HUD shows the distance.
- Tests: `packages/apps/server/src/modules/scripting/tests/raceArena.test.ts`.
