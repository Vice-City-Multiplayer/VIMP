# Natives notes

## Poses and animations

Source: the native table (hash, name, parameter letters, confidence). No game traffic was looked at.

| Native | Use | Confidence |
|---|---|---|
| `IS_PED_DUCKING` | crouch | inferred-medium |
| `IS_PED_RAGDOLL` | ragdoll | corroborated |
| `GET_PED_IS_DOING_COMBAT_ROLL` | roll | inferred-medium |
| `IS_PED_GOING_INTO_COVER`, `IS_PED_AIMING_FROM_COVER` | cover | corroborated (return `i`; read as low-byte bool) |
| `GET_IS_TASK_ACTIVE(ped, 287)` | cover, extra signal | corroborated native, task id 287 is a guess |
| `IS_PED_GETTING_INTO_A_VEHICLE`, `IS_PED_ENTERING_ANY_TRANSPORT` | enter | corroborated |
| `GET_VEHICLE_PED_IS_ENTERING`, `GET_SEAT_PED_IS_TRYING_TO_ENTER` | boarding info | corroborated |
| `IS_PED_RELOADING`, `IS_PED_IN_MELEE_COMBAT` | reload, melee | corroborated |
| `GET_GAMEPLAY_CAM_RELATIVE_PITCH` | `ab` | corroborated |
| `SET_PED_USING_ACTION_MODE(ped, on, -1)` | weapon raise and lower | corroborated, the `-1` is a guess |
| `TASK_DUCK(ped, ms)` | ghost crouch | corroborated |
| `TASK_ENTER_VEHICLE(ped, veh, timeout, seat, speed, flags)` | ghost enter, seat -2 means any | corroborated letters, flag values guessed |
| `TASK_LEAVE_VEHICLE(ped, veh, flags, e, a, i)` | ghost exit | corroborated letters; the last three parameters are passed as null/0 (guess) |
| `TASK_PUT_PED_DIRECTLY_INTO_COVER` (`evibfbbibbb`) | ghost cover | corroborated letters, the meaning of the booleans is a guess (crouch for `low`, facing left for `left`) |
| `TASK_RELOAD_WEAPON(ped, true)` | ghost reload | corroborated |
| `SET_IK_TARGET(ped, 1, null, 0, point, 0, 300, 300)`, `SET_PED_CAN_HEAD_IK` | head toward the aim point | corroborated letters, part 1 = head and world-space offset with a null entity are guesses |

Not in the table, so not done: ragdoll playback (ghost is held in place), combat-roll playback (sprint blend instead),
a crouch-walk (walk blend), cover side readback (derived from ducking and camera yaw), vehicle door index (`d`).
Everything degrades to a normal walk or stand when a native does nothing; each pose change is logged to `VIMP.log`
("VIMP pose local ..." and "VIMP ghost <name> pose ...").
## Appearance (agent/look)

Searched `natives.tsv` for COMPONENT, VARIATION, DRAWABLE, TEXTURE, PROP, HEAD_BLEND, OUTFIT, CLOTH, PERSCHAR, ITEM,
INVENTORY. Result: no ped component, prop or head blend natives exist in the dump; the classic hashes are not
reusable either, since every VI hash differs from the old table (for example `GET_ENTITY_COORDS` here is
`0x6C660BB25792A0F9`).

Used:

| Native | Params | Confidence | Use |
|---|---|---|---|
| `GET_ENTITY_MODEL` 0x6DEF2C9A2589560C | e -> h | corroborated | local model |
| `SET_PLAYER_MODEL` 0x895CEAF912BFC7FF | i, h, b -> | corroborated | change the local model; the bool is passed as false (meaning unknown) |
| `REQUEST_MODEL` 0x9DB903CF05D701C5 | h, b | corroborated | load before the swap; bool passed as true |
| `HAS_MODEL_LOADED` 0x622A2E49ED7C4747 | h -> b | corroborated | wait for the swap |
| `IS_MODEL_VALID` 0xF848F103C6D37271, `IS_MODEL_A_PED` 0x292E82253C0F6216 | h -> b | corroborated | refuse bad models |
| `SET_MODEL_AS_NO_LONGER_NEEDED` 0xD742B065B5269106 | h | corroborated | release after the swap |
| `GET_PLAYER_INDEX` 0x26A8372BB81C7A4F | -> i | corroborated | player argument of `SET_PLAYER_MODEL` |

Candidates seen but not used (guide confidence only): `_SET_PERSCHAR_OUTFIT(h, h)` and `_GET_PERSCHAR_OUTFIT(h) -> h`
work on persistent characters by hash, not on arbitrary peds; `VI_GIVE_ITEM_TO_PED_ASYNC`,
`_INVENTORY_EQUIP_ITEM_WITH_GUID` and the `_ITEMDATABASE_*` family suggest clothing may be inventory items in this
game. The mod therefore reads hashes for classic-style component natives from `dress.json` (see `docs/appearance.md`)
so they can be tried in game without a rebuild; with no file the calls are never made.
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

Findings from the game's own data (`natives.tsv`, static disassembly). Nothing here comes from network traffic.

## Netcode and networked entities

- `GET_ENTITY_SPEED_VECTOR` (0x95BE623A0D24F67E, `e b -> v`, corroborated) would give a world velocity, but the plugin
  derives velocity and yaw rate from successive `GET_ENTITY_COORDS` and `GET_ENTITY_ROTATION` reads instead: fewer
  natives to trust, and the same quantity the remote side extrapolates with.
- `GET_ENTITY_ROTATION_VELOCITY` (0x9749C5EA51F1FB46) is listed with a vector parameter and "inferred-medium"
  confidence; it is not used.
- Objects: the only creation natives in the table are `VI_CREATE_OBJECT_ASYNC` (0xB5D931480F975EE7, `avbbabbiai`, inferred-medium)
  and `VI_CREATE_VEHICLE_ASYNC`. ViceHook exposes `spawnPed` and `spawnVehicle` only, so the plugin does not spawn
  `obj` entities. Calling the async natives needs their pointer arguments reverse engineered first.
- Vehicle and ped ghosts reuse `make_ghost` (mission entity, invincible, visible), the same as player ghosts. Control
  handoff only stops calling `SET_ENTITY_COORDS_NO_OFFSET` / `SET_ENTITY_ROTATION` / `SET_ENTITY_VELOCITY` on the entity.
