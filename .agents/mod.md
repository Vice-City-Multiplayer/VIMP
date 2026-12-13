# The plugin

`packages/apps/mod` is a Rust `cdylib` that ViceHook (VODKA's ScriptHook-style loader) loads from `<VODKA>\mods`.
It links ViceHook with `raw-dylib` and the static CRT, so the DLL needs nothing else on the player's PC.

## Layout

```
src/lib.rs      DllMain: scriptRegister(script_main); the loop catches panics and gives up after 20
src/vh.rs       ViceHook's exports, stubbed under cfg(test)
src/nat.rs      typed wrappers over the natives the plugin uses (ids from ViceHook's NativeDB)
src/game.rs     the tick: files, local state, network, ghosts, name tags
src/net.rs      non-blocking UDP: hello until welcomed, pings, loss after 10 s
src/proto.rs    the wire messages (same as packages/shared/contracts/src/wire/messages.ts)
src/interp.rs   snapshots drawn 140 ms in the past, blended, snapped past 25 m
src/motion.rs   pure movement and seat logic: action from the ped's flags, move blend ratios, ghost steps, owners
src/cfg.rs      connect.json in, status.json and SixM.log out
```

## The ViceHook ABI

- A native takes 64-bit cells: an entity is 16 bytes (two cells), a vector is `{x, y}` then `{z, 0}` (two cells),
  a float is the low 32 bits of a cell.
- A returned vector is three packed floats; a returned entity is two cells.
- `spawnPed` / `spawnVehicle(model, &pos, heading, &mut entity) -> ok` wait for the model inside the call, and only on
  build 1.0.2.1 (`getGameVersion() == 0x6af783d4`).
- `drawText(text, x, y, scale, rgba, flags)` takes the alpha in the low byte of `rgba`.

## Rules

- No threads, no blocking calls on the fiber except resolving the server name once per join.
- A ghost spawns at most one entity per tick.
- `cargo test` covers the protocol, interpolation, movement and seat logic and the files; the natives are only exercised in the game.
