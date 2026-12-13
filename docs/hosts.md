# Hosts

VIMP never talks to the game directly. Everything it needs comes from a host: the loader that runs the plugin
inside the game process. Today the only host is ViceHook (`src/host/vicehook.rs`). The mod sees the `Host` trait in
`src/host/mod.rs` and reaches the active host through `host::current()`.

## Adding a host

1. Create `src/host/<name>.rs` with a type that implements `host::Host`, and a `load()` that returns
   `Result<YourHost, LoadError>`. Resolve exports at run time, never through a load-time import, so a missing or old
   host produces a log line and an inactive mod instead of a loader failure.
2. Add `pub mod <name>;` to `src/host/mod.rs`.
3. Add one arm to `select()` in `src/lib.rs` that tries your `load()`.
4. Test the binding with a lookup closure, as `vicehook.rs` does, and everything above it with `host::fake::Fake`.

`DllMain` calls `select()` once, installs the result and registers `script_main` through the host. On failure the
reason goes to `VIMP.log` next to the plugin and nothing else runs. At the start of the script the mod logs the host
name, its version, the game build, the optional exports it lacks and whether spawning works.

## What the mod needs

Required (no host without them): script registration (`script_register`, `script_unregister`, `script_wait`, the
script main runs on a fiber and yields with wait) and native invocation (`native_init`, `native_push`,
`native_call`). Natives take 64-bit cells: an entity is two cells, a vector is `{x, y}` then `{z, 0}`, a float is the
low 32 bits of a cell. A call returns a pointer to the result cells, or null.

Optional, each reported by `Host::caps()`:

| Capability | Used for | Without it |
| --- | --- | --- |
| log (`log_line`) | the host's own log | VIMP.log only |
| notify (`notify`) | on-screen messages | silent |
| spawn (`can_spawn`, `spawn_ped`, `spawn_vehicle`) | ghost players and their cars | no ghosts: players are not drawn, the loss is logged once and `status.json` reports `canSpawn: false` |
| draw_text, draw_rect | name tags, chat, HUD | nothing is drawn |
| block_input, keyboard, pad, in_view, game_base | reserved: not called yet | no effect |

`game_version` identifies the build; ViceHook can only spawn on build `0x6af783d4`, so its `can_spawn` is the
capability plus that build check. A host that spawns on every build simply returns true.

## Spawns

`spawn_ped(model, pos, heading)` and `spawn_vehicle(...)` create the entity and wait for its model inside the call,
returning the entity or `None`. The mod spawns at most one entity per tick and never calls them when `can_spawn()` is
false. Models are joaat hashes.

## ViceHook exports

Required: scriptRegister scriptUnregister scriptWait nativeInit nativePush64 nativeCall. Optional: logLine
showNotification spawnPed spawnVehicle drawText drawRect getGameVersion getHookVersion blockGameInput
keyboardHandlerRegister keyboardHandlerUnregister getPadState gameInView getGameBase nativeExists. Present in
ViceHook but unused: createTexture drawImage getHookKey setHookKey requestPluginReload spawnObject. The signatures of
getHookVersion, blockGameInput, gameInView and getGameBase are assumed (`u32()`, `void(int)`, `int()`, `usize()`) and
unverified against a running game.

## Natives

Generated from `mod id` in `src/nat.rs` by `node scripts/natives-doc.mjs`; a test fails when this table drifts.

<!-- natives:begin -->
| Native | Hash |
| --- | --- |
| PLAYER_PED_ID | 0x6471F11FF69D8A77 |
| GET_ENTITY_COORDS | 0x6C660BB25792A0F9 |
| GET_ENTITY_HEADING | 0x91D0AAF83DCF226A |
| GET_ENTITY_ROTATION | 0x3CD34B701F635079 |
| GET_ENTITY_MODEL | 0x6DEF2C9A2589560C |
| DOES_ENTITY_EXIST | 0xD1F0E9882BD42914 |
| IS_PED_ON_FOOT | 0x4C80A64DFE011982 |
| GET_VEHICLE_PED_IS_USING | 0xE5D157829F6B52FE |
| SET_ENTITY_COORDS_NO_OFFSET | 0x53E25C7ADC65CCAE |
| SET_ENTITY_HEADING | 0xBA3B9AE430D463F9 |
| SET_ENTITY_ROTATION | 0x0121BBE16337CEB2 |
| SET_ENTITY_VELOCITY | 0x91692E90E3664484 |
| SET_ENTITY_INVINCIBLE | 0x3BD903475A3C78C9 |
| SET_ENTITY_AS_MISSION_ENTITY | 0xF7D1A79123E63D77 |
| SET_BLOCKING_OF_NON_TEMPORARY_EVENTS | 0x9268240B607556B2 |
| SET_PED_CAN_RAGDOLL | 0xA95AB1D54ED7C88F |
| SET_PED_INTO_VEHICLE | 0x61E3F9C208A4F29D |
| DELETE_ENTITY | 0x42E65B68B32C7387 |
| GET_SCREEN_COORD_FROM_WORLD_COORD | 0x3374F13934AF2850 |
| BLIP_ADD_FOR_COORDS | 0x09692FFDAAB262AC |
| SET_BLIP_COORDS | 0x1DC2B631B0098B0A |
| DOES_BLIP_EXIST | 0xBF7F4C4E327D05E8 |
| REMOVE_BLIP | 0xB8555AB50D3C3625 |
| IS_ENTITY_DEAD | 0x18AFB44582A4E077 |
| FREEZE_ENTITY_POSITION | 0x294E68AB82610485 |
| NEW_LOAD_SCENE_START_SPHERE | 0x40D0E830AEC0755A |
| IS_LOAD_SCENE_LOADED | 0xA3F8F868F6F608E4 |
| NEW_LOAD_SCENE_STOP | 0x63C1863CA574FEE6 |
| SET_CLOCK_TIME | 0x04D21127C5AD3A60 |
| SET_MISSION_FLAG | 0xA57D0A7C46C570F5 |
| SCRIPT_THREAD_ITERATOR_RESET | 0x232797B2C6C7D147 |
| SCRIPT_THREAD_ITERATOR_GET_NEXT_THREAD_ID | 0x817C8283C31C04E9 |
| PAUSE_CLOCK | 0x6D40C881B2E5A6F3 |
| SET_WEATHER_TYPE | 0x01F6A4A5A6E8B0E5 |
| GET_PREV_WEATHER_TYPE_HASH_NAME | 0x4358CD16B414BD51 |
| GET_NEXT_WEATHER_TYPE_HASH_NAME | 0x09D5557CAEFDE2C9 |
| CLEAR_WEATHER_TYPE_PERSIST | 0xECE1B51627A201A3 |
| CLEAR_OVERRIDE_WEATHER | 0x9001C33C7F5C670E |
| GET_ENTITY_SPEED | 0x5ACC207E04945AEF |
| IS_PED_WALKING | 0xD464F8E521B3E7B4 |
| IS_PED_RUNNING | 0xE890D75D3AD79003 |
| IS_PED_SPRINTING | 0xD3F03E97A81BA832 |
| IS_PED_JUMPING | 0xFF5F4068312543A6 |
| IS_PED_FALLING | 0x0E3B205C046D5EFD |
| IS_PED_IN_PARACHUTE_FREE_FALL | 0xF0E3EDFF82317425 |
| IS_PED_SWIMMING | 0xED6A4B3D621CD89C |
| IS_PED_SWIMMING_UNDER_WATER | 0xAC66D0CB3FDB7965 |
| IS_PED_CLIMBING | 0xB74019DCAC1734B0 |
| IS_PED_VAULTING | 0x0A8CF4A1EE838F2E |
| TASK_GO_TO_COORD_ANY_MEANS | 0x8705C177A43BB734 |
| SET_PED_DESIRED_MOVE_BLEND_RATIO | 0x8E96ED3AE167D537 |
| TASK_JUMP | 0xFB1F984EF51BF79E |
| TASK_CLIMB | 0xBCAEED0E7626033D |
| CLEAR_PED_TASKS | 0xE9500D321E10C3ED |
| CLEAR_PED_TASKS_IMMEDIATELY | 0x834CDF67555CB075 |
| SET_PED_KEEP_TASK | 0xF043FD1068E2C789 |
| GET_PED_IN_VEHICLE_SEAT | 0x8F49AC9944BF22DD |
| IS_VEHICLE_SEAT_FREE | 0x355B131B1FAD3E4E |
| GET_VEHICLE_MAX_NUMBER_OF_PASSENGERS | 0xEA19D1F9563AA0E3 |
| SET_VEHICLE_DOORS_LOCKED | 0xF8A2AA2669087595 |
| SET_PED_CONFIG_FLAG | 0x40BE3B9CE6EC01B3 |
| SET_PED_CAN_BE_KNOCKED_OFF_VEHICLE | 0xE4B883B7859ACA96 |
| SET_ENTITY_VISIBLE | 0x37B27ED0E86B4B03 |
| SET_ENTITY_ALPHA | 0xE2618458F20896D4 |
| IS_ENTITY_VISIBLE | 0x805BFB3500369134 |
| IS_ENTITY_ON_SCREEN | 0x272487E09EC3EA2A |
<!-- natives:end -->
