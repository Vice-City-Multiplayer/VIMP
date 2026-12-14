# Resource: hideseek (Hide and Seek)

`examples/resources/hideseek` is a self-contained round based gamemode for a dedicated server.

## Round flow

1. **waiting / lobby**: needs `minPlayers` (2). A lone player is told the mode needs at least two players and that it
   starts by itself. `lobbyMs` countdown once enough players are in.
2. **hiding** (`headStartMs`): one seeker is picked (random among the players who have been seeker the fewest times, so
   it rotates). The seeker is teleported to `seekerSpawn`, frozen and covered by a full-screen black `rect` overlay
   (`hs.blind`); hiders are teleported to the `hideSpawns` points (cycled) and have the head start to run. If players
   drop below the minimum the round is cancelled and everybody is released.
3. **round** (`roundMs`): the seeker is released and the overlay removed. A hider is **found** when a seeker is within
   `foundRadius` metres, or when a seeker hits them (`playerHit`, can be disabled with `hitFinds`). A found hider
   becomes a seeker (toast to all). Seekers earn `reward.find`.
4. **results** (`resultsMs`), then the next round starts automatically.

## Winning

- The last hider wins: when the final hider is found, the last one found (the one who held out longest) wins.
- When `roundMs` runs out, all hiders still hidden win.
- If every hider leaves the server, the last hider who left or was found wins. If the only seeker leaves, a random
  hider is promoted.

Winners are stored in `vimp.storage` key `wins` (`{ name: n }`) and rewarded with `vimp.emit('economy:add', name,
amount, xp)` using `reward.winner` (ignored when there is no economy resource).

## Hints

When the time left is below `hintWhenLeftMs` (60 s), every `hintEveryMs` (30 s) each seeker gets a toast with the
distance to the nearest hider (`Hint: nearest hider is 42 m away`).

## config.json

| Key | Meaning |
|---|---|
| `seekerSpawn`, `hideSpawns` | positions (placeholders around the server spawn) |
| `minPlayers`, `lobbyMs`, `headStartMs`, `roundMs`, `resultsMs` | timings in ms |
| `foundRadius`, `hitFinds`, `seekerWeapon` | find rules; `seekerWeapon` is an optional weapon hash (empty: none) |
| `hintEveryMs`, `hintWhenLeftMs` | hint timing |
| `reward` | `{ winner: [amount, xp], find: [amount, xp] }` |

The owner must adjust all points in game (stand where you want a hiding start, read `/pos`, edit, `restart hideseek`).

## Commands

`/hs` prints the phase, your role and your wins.

## Tests

`tests/hideseek.test.ts`: lone player, frozen and blinded seeker with release, proximity find and last-hider win, hit
find, hints and time-limit win, seeker leaving, seeker rotation.
