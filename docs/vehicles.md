# Vehicle sync

A player in a vehicle sends `veh` (model, position, rotation, `o`, `s`, see [protocol.md](protocol.md)). On top of that
the driver sends `veh.x`, the vehicle extras. Every field is optional and small; clients and bots that do not send them
keep working, and ghosts only apply what they have received.

## Wire: `veh.x`

| Field | Meaning | Range |
|---|---|---|
| `c` | primary and secondary colour, palette index | `[0..255, 0..255]` |
| `k` | primary and secondary colour, `RRGGBB` | `["ff0000", "00ff00"]` |
| `l` | lights bitmask: 1 headlights, 2 high beam, 4 left indicator, 8 right indicator, 16 brake, 32 reverse, 64 siren | 0..127 |
| `d` | doors open, bit per door (0 front left, 1 front right, 2 rear left, 3 rear right, 4 hood, 5 trunk) | 0..255 |
| `db` | doors broken off, same bits | 0..255 |
| `wn` | windows broken, bit per window | 0..255 |
| `ty` | tyres burst, bit per wheel index | 0..65535 |
| `bh`, `eh` | body and engine health, permille | 0..1000 |
| `e` | engine running | bool |
| `sa` | steering angle, positive is left | -1..1 |
| `ws` | wheel speed along the vehicle, m/s, negative in reverse | -300..300 |
| `hb`, `hn` | handbrake, horn | bool |
| `pl` | number plate text, printable ASCII | at most 8 characters |
| `lv`, `ex` | livery index, extras bitmask | 0..255, 0..65535 |

A state with any value outside these ranges is dropped whole, like every other invalid state.

### Deltas

The mod sends only what changed: a full set every 90 states (about 3 s) and when a vehicle is entered, and in between
only fields that moved noticeably. The server keeps the merged extras per player (reset when the vehicle model changes
or the player gets out) and relays the full merged `x` in every snapshot, so a late joiner or a lost packet never
leaves a ghost half-updated. Clients merge what they receive the same way.

## What the mod reads and applies

Only natives from the game's own native table are used (`docs/natives-notes.md`). Some fields have no usable native and
are carried on the wire only: the mod logs `VIMP vehicle sync: no native known for ...` once per kind.

| Field | Read from the local vehicle | Applied to a ghost vehicle |
|---|---|---|
| `c` | `GET_VEHICLE_COLOURS` | no native known (needs `SET_VEHICLE_COLOURS`) |
| `k`, `pl`, `lv`, `ex` | not readable | no native known |
| `l` | siren with `IS_VEHICLE_SIREN_ON`; brake and reverse derived from the speed; headlights, high beam and indicators only when a script set them | `SET_VEHICLE_LIGHTS`, `SET_VEHICLE_FULLBEAM`, `SET_VEHICLE_INDICATOR_LIGHTS`, siren natives |
| `d`, `db` | `IS_VEHICLE_DOOR_FULLY_OPEN`, `_IS_VEHICLE_DOOR_BROKEN` | `SET_VEHICLE_DOOR_OPEN` / `SHUT` / `BROKEN` |
| `wn`, `ty` | `IS_VEHICLE_WINDOW_INTACT`, `IS_VEHICLE_TYRE_BURST` | `REMOVE_VEHICLE_WINDOW`, `SET_VEHICLE_TYRE_BURST` / `FIXED` |
| `bh`, `eh` | `GET_VEHICLE_BODY_HEALTH`, `GET_VEHICLE_ENGINE_HEALTH` | `SET_VEHICLE_BODY_HEALTH`, `SET_VEHICLE_ENGINE_HEALTH`, never below 150 / 350 permille; ghosts stay invincible and engine fires are disabled |
| `sa` | estimated from the yaw rate and the speed (bicycle model, smoothed) | `SET_VEHICLE_STEER_BIAS` every frame |
| `ws` | forward speed from `GET_ENTITY_SPEED_VECTOR` | `SET_VEHICLE_FORWARD_SPEED` every frame so the wheels turn |
| `e` | not readable | `SET_VEHICLE_ENGINE_ON`; a ghost vehicle starts with the engine on |
| `hb`, `hn` | not read | handbrake only; no horn trigger native |

Slow values (colours, doors, windows, tyres, health) are read 5 times a second; steering and speed on every state.

## Seats

`veh.s` is the seat (-1 driver) and `veh.o` the owner of the vehicle a passenger sits in. A ghost that boards puts itself
into the owner's ghost vehicle at that seat. If the seat is taken by someone else it takes the first free passenger seat,
and when the seat changes (or the wanted seat frees up) it moves there without leaving the vehicle. The driver seat is
never taken by a passenger.

The server knows who sits where: `player.vehicle.occupants` is `[{ id, seat }]` for the vehicle the player is in (the
owner is the driver, passengers have `veh.o` = owner), `player.vehicle.owner` is the owner id. The relay helpers
`occupantsOf` and `freeSeats` (`relay/services/vehicleExtras.ts`) turn that into the free seats of a vehicle.

## Scripting

`player.vehicle` is `null` or `{ model, position, seat, owner, occupants, colour, rgb, plate, bodyHealth, engineHealth,
engineOn, lights, doors, brokenDoors, brokenWindows, burstTyres }`; fields the client did not report are `null` (masks
are `0`). `player.vehicleSet(options)` sends `{ a: 'vehicleset', ... }` and the mod applies it to the vehicle the player
is in:

```js
player.vehicleSet({ colour: 12, plate: 'VIMP', bodyHealth: 1000, doors: 0b11, lights: 1, fix: true });
```

`colour` is a palette index or `[primary, secondary]`, `rgb` a hex string or pair, `doors` the open mask, `fix` repairs
the vehicle first. Out-of-range values make the action invalid and it is dropped.

## Bots

`--mode drive`, `chaos` and `--replay` drivers send extras: a colour and plate per bot, headlights, indicators and
steering from the turn rate, wheel speed from the speed. Passengers send none.
