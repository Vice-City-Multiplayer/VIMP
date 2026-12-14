# One server per gamemode

`servers/modes.json` describes seven dedicated servers, each running a single gamemode plus the `admin` and `welcome`
resources: `deathmatch`, `teams`, `race`, `derby`, `ctf`, `hideseek` and `timetrial`. Ports start at
`basePort` (7801) in the order of the file.

```
node scripts/modes.mjs [outDir] [serverJs] [--only=race,derby] [--host=play.example.com]
```

For every mode this writes `<outDir>/<mode>/` with `server.json`, `server.js` and `resources/` (the examples copied from
`examples/resources`, with the per-mode `config` overrides merged into their `config.json`). Run one with
`cd <outDir>/<mode> && node server.js`. `<outDir>/deploy.sh` starts one Docker container per mode (`vimp-<mode>`, host
network), which leaves other containers alone.

Balance numbers can be changed without a restart: put a `tunables.json` next to the `server.json` of a mode (start from
`examples/tunables.json`, see [tunables.md](tunables.md)). The generator does not write one, so every mode starts with
the numbers of its `config.json`.

Every mode announces itself to the masters listed in `modes.json`, so each shows up separately in the launcher.

Coordinates, models and weapon hashes in the example configs are placeholders: adjust them in game before opening a
server to players. Staff are named in `admin/config.json` (empty by default).

Freeroam is not a separate server: the main `GTA VI Freeroam Server` runs the `freeroam`, `economy`, `shop`, `events` and `world` resources (plus `admin` and `welcome`) next to Kerosene. A master lists at most eight servers per address, so keeping freeroam on the main server also keeps all seven modes listed.
