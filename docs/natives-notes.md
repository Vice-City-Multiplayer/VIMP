# Natives notes

## Vehicle sync

Source: the native table in `natives.tsv` (hash, name, parameters, confidence). No game traffic was used.

Used, with the table's confidence:

| Native | Params | Confidence |
|---|---|---|
| `GET_VEHICLE_COLOURS` | `e a a` (two ints written through pointers) | inferred-medium |
| `IS_VEHICLE_TYRE_BURST` | `e i b` | inferred-medium |
| `IS_VEHICLE_WINDOW_INTACT`, `IS_VEHICLE_DOOR_FULLY_OPEN` | `e i` | corroborated |
| `_IS_VEHICLE_DOOR_BROKEN` | `e i` | guide |
| `GET_VEHICLE_BODY_HEALTH`, `GET_VEHICLE_ENGINE_HEALTH` | `e` | corroborated |
| `IS_VEHICLE_SIREN_ON`, `GET_NUMBER_OF_VEHICLE_DOORS` | `e` | inferred-medium |
| `GET_ENTITY_SPEED_VECTOR` | `v b` (relative: `y` is forward) | corroborated |
| `SET_VEHICLE_DOOR_OPEN` / `SHUT` / `BROKEN` | `e i b b` / `e i b` / `e i b` | corroborated |
| `SET_VEHICLE_TYRE_BURST` / `SET_VEHICLE_TYRE_FIXED` | `e i b f` / `e i` | inferred-medium |
| `REMOVE_VEHICLE_WINDOW` | `e i` | corroborated |
| `SET_VEHICLE_BODY_HEALTH`, `SET_VEHICLE_ENGINE_HEALTH` | `e f` | corroborated |
| `SET_VEHICLE_ENGINE_ON` | `e b b b` | corroborated |
| `SET_VEHICLE_LIGHTS` | `e i` (0 normal, 2 forced on) | corroborated |
| `SET_VEHICLE_FULLBEAM`, `SET_VEHICLE_INDICATOR_LIGHTS`, `SET_VEHICLE_ACT_AS_IF_HAS_SIREN_ON` | `e b`, `e b b`, `e b` | inferred-medium |
| `SET_SIREN_WITH_NO_DRIVER`, `SET_VEHICLE_HANDBRAKE`, `SET_VEHICLE_STEER_BIAS`, `SET_VEHICLE_FIXED`, `SET_DISABLE_VEHICLE_ENGINE_FIRES` | | corroborated |
| `SET_VEHICLE_FORWARD_SPEED` | `e f b` | corroborated |

Missing from the table, so not applied (the wire carries them): vehicle colour setters (palette and custom RGB),
number plate text get and set, livery and extras setters, a siren toggle, a horn trigger, a door angle getter,
getters for lights, indicators, engine running and steering. In `vnat.rs` the unavailable hashes are `0`: put a hash
there and the matching wrapper starts working.

Guesses to verify in game: the sign of `SET_VEHICLE_STEER_BIAS` (positive is taken as left), the meaning of the third
parameter of `SET_VEHICLE_FORWARD_SPEED` (passed `false`), whether `IS_VEHICLE_TYRE_BURST` and `IS_VEHICLE_WINDOW_INTACT`
return sane values for wheel and window indices a vehicle does not have, the wheel index order (0 left front, 1 right
front, 4 left rear, 5 right rear), and the door index order.
