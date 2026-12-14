# Natives notes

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
