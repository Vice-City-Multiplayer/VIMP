# The plugin

`packages/apps/mod` is a Rust `cdylib` that ViceHook (VODKA's ScriptHook-style loader) loads from `<VODKA>\mods`.
It resolves ViceHook's exports at load time (a missing or old ViceHook logs a line and leaves the mod inactive) and uses the static CRT, so the DLL needs nothing else on the player's PC. Hosts: see `docs/hosts.md`.

## Layout

```
src/lib.rs      DllMain: scriptRegister(script_main); the loop catches panics and gives up after 20
src/host/       the Host trait, the ViceHook binding (host/vicehook.rs) and a fake host for tests
src/vh.rs       re-export of Ent
src/nat.rs      typed wrappers over the natives the plugin uses (ids from ViceHook's NativeDB)
src/game.rs     the tick: files, local state, network, ghosts, name tags
src/net.rs      non-blocking UDP: hello until welcomed, pings, loss after 10 s
src/proto.rs    the wire messages (same as packages/shared/contracts/src/wire/messages.ts)
src/interp.rs   snapshot buffer: adaptive delay, interpolation, extrapolation, snap past the teleport limit
src/timeline.rs server-time playback line, jitter estimate, ping clock sync
src/predict.rs  pure extrapolation and error-blending maths
src/entbuf.rs   pure entity buffer, ownership edges, state gate and send budget
src/entities.rs networked entities: ghosts, control handoff, states out
src/motion.rs   pure movement and seat logic: action from the ped's flags, move blend ratios, ghost steps, owners
src/cfg.rs      connect.json in, status.json and VIMP.log out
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
