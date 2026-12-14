# Netcode: prediction, lag compensation, networked entities

Everything here is additive on top of `docs/protocol.md`: a mod or server without these fields keeps working. All
messages are plain JSON. Source of truth for the types: `packages/shared/contracts/src/wire/entity.ts` and
`messages.ts`.

## Server time

The server has a clock in milliseconds since it started (`LagComp.serverTime`).

- `pong` carries `ts` (server time when it answered) and `snap` carries `ts` (server time when the datagram was built).
- `ping` may carry `rtt` (the client's smoothed round trip in ms). It is a claim, only used to bound lag compensation.

## Client prediction and smoothing (mod)

Files: `timeline.rs`, `predict.rs`, `interp.rs`, `entbuf.rs`.

- **Timeline.** Every snapshot is keyed by its server `ts`. The client keeps the minimum `arrival - ts` of the last 64
  snapshots (`base`, moved by at most 1 ms per snapshot, re-synced at once past 150 ms) and plays the world at
  `now - base - delay`. Without `ts` (an old server) the arrival time is the key.
- **Adaptive delay.** `delay = interval + mean_excess + 2 * deviation + 6 ms`, clamped to 60-250 ms. `interval` is the
  smoothed gap between snapshots of that player, `excess` is how much later than the fastest snapshot each one arrived.
  Each ghost has its own timeline, so far players at 5 Hz get a longer delay than near ones at 30 Hz.
- **Reordering and duplicates.** Buffers are sorted by key; a repeated key replaces, an older key than the buffer drops
  when full, and a snapshot older than the newest does not feed the jitter estimate.
- **Dead reckoning.** When the playback time passes the newest snapshot the state is extrapolated with the velocity and
  the yaw rate measured over the last >= 40 ms (capped at 150 m/s and 720 deg/s). Full speed for 100 ms, then the rate
  fades linearly to zero at 250 ms and the ghost holds still: the extra distance is at most `0.175 * v`, so it never
  overshoots a stop by more than that. Vehicles extrapolate position and yaw.
- **Teleports.** Two snapshots further apart than `25 m + 60 m/s * gap` are a teleport: no interpolation, no velocity.
- **Blending.** `Smoother` follows the target with the measured velocity (no lag on a moving target) and blends the
  remaining error with a 33 ms time constant (95 % in 100 ms). An error above `3 m + 0.25 * speed`, a frame gap above
  250 ms, or a switch between foot and vehicle snaps.
- **Clock sync.** The first 6 pings go out every 300 ms, then every 2 s. `ClockSync` keeps the server offset of the
  lowest round trip of the last 8 pongs (NTP style) and the smoothed RTT. The offset only bounds the shot timestamp (it
  must be within [server now - 1 s, server now]); the playback timeline itself comes from the snapshots.

## Lag compensation (server)

Files: `History.ts`, `LagComp.ts`, `Combat.ts`.

- Every accepted state is recorded per player (`HISTORY_MS` = 1000, at most 128 entries).
- A `hit` may carry `ts`: the server time of the snapshot the shooter was looking at, `play_time(now)` of the victim's
  timeline in the mod. The server rewinds the victim to `ts` before the range check (`MAX_HIT_RANGE`, 400 m).
- The rewind is `clamp(now - ts, 0, min(250 ms, min(rtt, 400) + 100 ms))`, where `rtt` is the shooter's claim (100 ms
  when unknown). A `ts` from the far past, in the future or not a number is clamped, so a cheater gains at most 250 ms.
- Only the victim is rewound. The attacker's latest state is already as old as the shot (it was sent when they fired),
  so rewinding it as well would count the same latency twice.
- There is no aim or line check: `aim` is a point the client chooses and melee and explosives would be rejected. The
  server only validates range, damage, rate and the dead flag, as before.

## Networked entities

Vehicles, objects and peds that exist for the server, not as part of a player. Scripts create them
(`docs/scripting.md`); the server relays them to nearby players and decides which player simulates each one.

### Messages

| `t` | Direction | Fields |
|---|---|---|
| `entcreate` | server -> client | `id`, `ty` (`veh`, `obj`, `ped`), `m` (model), `p`, `r` (pitch, roll, yaw), `fx?` (fixed: never simulated), `dr?` (driver player id) |
| `entdel` | server -> client | `id`: destroyed, or out of range (the client despawns the ghost) |
| `ent` | server -> client | `ts`, `es`: `{ id, p, r, v?, w?, tp?, g?, dr? }` at most 8 per datagram; `v` m/s and `w` deg/s as measured by the owner; `tp` + `g` after a script moved it; `dr` while a player drives it. Never sent to the owner except for `tp` |
| `ctrl` | server -> client | `id`, `own`, `g`: you now simulate it (`own: true`) or no longer do |
| `entst` | client -> server | `id`, `g?`, `st` (`p`, `r`, `v?`, `w?`): state of an entity you control |
| `entdrv` | client -> server | `id`, `on`: the player sits in (or left) the driver seat of a vehicle entity |

`t` is the message type, so the entity type is `ty` and `ent` is a batch.

### Ownership

`Entities.ts`, `Ownership.ts`, `EntityCast.ts`. Reassigned every 500 ms (and at once on a leave, a drive or a create).

1. A player who reported driving the vehicle (`entdrv`, within 30 m, alive) owns it.
2. Otherwise the nearest alive player within `OWN_RANGE` = 500 m owns it.
3. The current owner keeps it while within 500 m, unless another player is closer by `HANDOVER_MARGIN` = 100 m and the
   owner has held it for `MIN_HOLD_MS` = 3 s (no flapping when two players stand at similar distances).
4. If the owner leaves, dies or drifts past 500 m, the nearest other player takes over; with nobody in range the entity
   has no owner and stays where it was (it is not simulated).
5. Fixed entities never have an owner.

`ctrl` goes to the new owner after its `entcreate` (it is retried until the client knows the entity) and `own: false`
to the old one. The script events `ownerChanged` and `entity.owner` follow it.

### States

- The server drops an `entst` from anyone but the owner, with a stale generation `g` (a script moved the entity, so
  states sent before the teleport are ignored), further than 700 m from the sender, or faster than
  `350 m/s * dt + 25 m` from the last state.
- Entity states cost a quarter of a message of the 60/s per-player allowance. The mod sends at most 100 a second in
  total, and per entity at most every 50 ms when it moved (> 5 cm or > 0.5 deg) and every 1 s when still.

### Interest

A player is told about the 128 nearest entities within 600 m (`entcreate`); an entity is dropped (`entdel`) beyond 700 m.
Snapshots go out when an entity changed, at most every 50 ms, only to players who know it.

### Mod side (`entities.rs`, `entbuf.rs`)

- Not owner: a ghost vehicle or ped is spawned (one spawn per tick, shared with players), positioned from an
  `EntBuf` (same timeline, interpolation, extrapolation and smoothing as players). A teleport clears the buffer.
- `ctrl own`: the ghost stops being positioned and becomes the real thing: the game simulates it from where it is, the
  mod reads position and rotation each frame, derives `v` and `w` and sends `entst`. `ctrl` before `entcreate` is
  remembered. Losing control seeds the smoother with the real position and goes back to blending toward the server track.
- A player who sits in the driver seat of a ghost vehicle stops being positioned at once and sends `entdrv`.
- While a player drives an entity, other clients despawn their copy (`dr`): the driver's own vehicle ghost, which comes
  from the player state, represents it. When the driver leaves it reappears at the entity's state.
- Objects are not spawned: ViceHook has `spawnPed` and `spawnVehicle` only (see `docs/natives-notes.md`).

## Constants

| What | Value |
|---|---|
| Playback delay | 60-250 ms, adaptive |
| Extrapolation | full 100 ms, zero at 250 ms |
| Blend | 100 ms (tau 33 ms) |
| History | 1 s, 128 entries |
| Max rewind | 250 ms, and rtt + 100 ms |
| Entity ownership range | 500 m, margin 100 m, hold 3 s |
| Entity interest | 600 m in, 700 m out, 128 entities |
| Entities per server | 1000 |
| Entities per client | 192 |

## Guesswork and limits

Nothing here was run in the real game.

- Whether `ts` of a snapshot maps to the victim's history exactly: the snapshot is built from the roster state, which
  is the last state received (up to one tick plus uplink older than "now"). The history is keyed by receive time, so the
  two agree to within about one tick. Tune `RTT_SLACK_MS` if hits at range feel off.
- The shooter's `rtt` is a client claim; the 250 ms ceiling is what actually bounds abuse.
- `GET_ENTITY_*` finite differences give `v` and `w`; no velocity natives are used.
- Vehicle ghosts have `SET_ENTITY_INVINCIBLE` and are mission entities like player ghosts; whether the game lets the
  player drive such a ghost and keeps its physics after control is taken is unverified.
- Passengers cannot ride entity vehicles (`veh.o` only knows player vehicles).
- Owned peds only stand still: nothing makes them walk.
- An entity nobody owns is frozen at its last state.
