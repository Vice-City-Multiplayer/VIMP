# Resource: timetrial (single-player time trial)

`examples/resources/timetrial` is a self-contained time trial. Each player races alone against the clock, so it works
with one player on the server; several players can run at the same time without affecting each other.

## Commands

| Command | Does |
|---|---|
| `/tt` | menu with every track, `Records` and `Quit run` (`player.ui.menu('tt', ...)`) |
| `/tt <track id>` | start a track directly |
| `/tt best` | your best and the global record per track |
| `/tt quit` | cancel the current run |

## A run

1. The vehicle of the track is spawned at `start` with `heading` (`player.spawnVehicle`) and the player is frozen for
   `countdownMs` with one toast per second.
2. `GO!`: the player is released and the clock starts (the clock is the sum of `tick` intervals, `tickRate` 20 so about
   50 ms resolution).
3. Checkpoints must be taken in order, within `radius` metres (XY) and `zTolerance` (height). Each shows a toast with
   the split and the gap to your personal best split. The last checkpoint is the finish.
4. The run is cancelled on `/tt quit`, death, leaving, or after `timeoutMs`.

## Delta HUD (no ghost)

Top centre: running time, the delta against your personal best and the checkpoint counter. The live delta is the
elapsed time minus the time the personal best had at the same progress, interpolated between the best run's split
times by the distance covered on the current leg; green is ahead, red behind. Without a personal best it shows
`No best yet`. The HUD redraws only when the text changes.

## Storage and economy

- `pb`: `{ trackId: { playerName: { ms, splits } } }`, personal bests.
- `wr`: `{ trackId: { name, ms, splits } }`, the global record, announced in chat when beaten.
- Rewards via `vimp.emit('economy:add', name, amount, xp)` (ignored if no economy resource): `reward.finish` for every
  finish, `reward.personalBest` and `reward.globalBest` on top when beaten.

## config.json

`countdownMs`, `timeoutMs`, `zTolerance`, `reward` and `tracks`, a list of up to 18:

```json
{ "id": "harbor", "name": "Harbor Sprint", "vehicle": "18f25ac7", "start": [x, y, z], "heading": 90,
  "radius": 12, "checkpoints": [[x, y, z], ...] }
```

Coordinates and model hashes are placeholders around the server spawn: **the owner must adjust tracks in game** (drive
the route, note `/pos` at every checkpoint, edit the file, `restart timetrial`). Changing checkpoints of an existing
track invalidates its stored splits: delete `data/timetrial.json` entries or accept that the delta is hidden until a
new personal best is set.

## Tests

`tests/timetrial.test.ts`: menu and countdown, first time bests and rewards, delta HUD and personal best update, no
record stolen by a slower player, quit, death, timeout, unknown track and leaving.
