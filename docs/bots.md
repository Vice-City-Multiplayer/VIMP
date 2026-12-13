# Test bots

`packages/apps/bots` connects fake players to a server over the normal game protocol, so you can test a server and the
mod without other people. In game they look like real players: nametags, minimap blips and the Shift list.

```
pnpm bots --server rodyherrera.com --count 5 --mode walk --near YourName
node packages/apps/bots/dist/bots.js --server 127.0.0.1:7788 --mode drive --at=-1034,22,14 --seconds 120
```

Build the single file with `pnpm --filter @vimp/bots build` (`dist/bots.js`, needs only Node 22+), so it can also run
on the VPS next to the server. Stop it with Ctrl+C; the bots say `bye` and leave.

| Mode | What the bots do | Tests |
| --- | --- | --- |
| `walk`, `run`, `sprint` | Go round a circle at that gait | animations, interpolation |
| `idle` | Stand on a ring | nametags, blips, the player list |
| `drive` | Pairs: one drives a circle, the other rides as passenger | vehicles, shared vehicles, `/tp` to a driver |
| `follow` | Stay around a player; up to 3 get in their vehicle | shared vehicles from your own car |
| `chat` | Walk and talk every 15 s | chat, rate limits |
| `idle` with `--count 2000` | Fill the server | load, the 2000 player cap |
| `churn` | Leave after 8 to 20 s and come back | join and left lines, reconnects |
| `chaos` | Run and sprint with jumps, then take a car (the model a real player drives, or `--vehicle`) and drive off, 36 s cycles | jump animation, vehicles appearing, players hopping into cars |

Where they gather: `--at=x,y,z` (use `=` when x is negative), else the server's spawn point, else the player named by
`--near` (or the first real player). Use `/pos` in game to get coordinates.

Models: `--ped <hex>` picks the bots' ped model; the default `0` makes the mod draw them with your own character.
`--vehicle <hex>` picks the car; without it the bots take the model of any car a real player drives on the server.

Other flags: `--count` (1 to 2000; above 16 the joins are not listed one by one), `--radius` (circle size, default 12 m), `--name` (prefix, default `Bot`),
`--password`, `--seconds` (leave after that long).
