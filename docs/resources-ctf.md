# Resource: ctf (Capture the Flag)

`examples/resources/ctf` is a self-contained two-team gamemode. Run it as the only gamemode on a dedicated server.

## Round flow

`waiting` (fewer than `minPlayers`, a lone player gets a fallback message) -> `lobby` (`lobbyMs`) -> `countdown`
(`countdownMs`, players teleported to their base, armed and frozen) -> `round` -> `results` (`resultsMs`) -> `waiting`,
and so on without any admin action. The round is cancelled if players drop below `minPlayers`.

## Teams

- Players are assigned on join to the smaller team (ties: lower score, then random). At the start of every round the
  roster is shuffled and dealt alternately, so teams differ by at most one player.
- Every assignment emits `vimp.emit('arena:team', playerName, teamName)` for the arena resource.

## Flags

- Each team has a flag at its `base`. It is shown in the HUD as a flag marker line per team (`Red flag: at base`,
  `Blue flag: Ana`, `Red flag: dropped 24s`) and a per-player hint (`Enemy flag 123 m`, `Bring the flag to your base!`).
- The server also calls `vimp.createObject(flagModel, ...)` for each flag and moves it with the carrier. Per
  `docs/netcode.md` the mod does not spawn objects yet, so the entity is invisible to players today; the HUD is the
  marker that works. Failures to create it are logged and ignored.
- **Pickup**: an enemy player within `pickupRadius` (XY+Z) of a flag that is home or dropped takes it.
- **Drop**: the carrier dies or leaves the server; the flag stays where the carrier was.
- **Return**: a dropped flag returns home after `flagReturnMs`, or immediately when a player of its own team touches
  it.
- **Capture**: the carrier within `captureRadius` of its own base while its own flag is home scores a capture; the
  captured flag returns home.
- The first team to `capturesToWin` wins; `roundMaxMs` ends the round (higher score wins, equal is a draw). Dead players
  are revived at their base after `respawnMs`.

## Storage and economy

`vimp.storage` key `stats`: `{ wins: { name: n }, captures: { name: n } }` (`wins` counts rounds won by each member of
the winning team). Rewards through `economy:add` (ignored if no economy resource): `reward.capture` to the capturer and
`reward.winner` to every member of the winning team, both `[amount, xp]`.

## config.json

| Key | Meaning |
|---|---|
| `teams` | two entries `{ name, color (RRGGBBAA), base: [x, y, z] }` |
| `capturesToWin`, `pickupRadius`, `captureRadius`, `spawnSpread` | game rules in metres and captures |
| `flagReturnMs`, `respawnMs`, `minPlayers`, `lobbyMs`, `countdownMs`, `roundMaxMs`, `resultsMs` | timings |
| `flagModel`, `weapon`, `ammo` | placeholder model hash and weapon hash |
| `reward` | `{ winner: [amount, xp], capture: [amount, xp] }` |

The base coordinates are plausible placeholders near the server spawn (150 m apart): **the owner must adjust them in
game** (stand at each base, read `/pos`, edit the file, `restart ctf`).

## Commands

`/ctf` shows the status, your team and your stats.

## Tests

`tests/ctf.test.ts`: lone player, balanced teams, base spawn and freeze, flag objects, pickup and capture with rewards,
drop on death, touch return, timeout return, carrier leaving, and the next round starting by itself.
