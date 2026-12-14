# Test bots

`packages/apps/bots` connects fake players to a server over the normal game protocol, so you can test a server and the
mod without other people. In game they look like real players: nametags, minimap blips and the Shift list.

```
pnpm bots --server play.example.com --count 5 --mode walk --near YourName
node packages/apps/bots/dist/bots.js --server 127.0.0.1:7788 --mode drive --at=-1034,22,14 --seconds 120
```

Build the single file with `pnpm --filter @vimp/bots build` (`dist/bots.js`, needs only Node 22+), so it can also run
on the VPS next to the server. Stop it with Ctrl+C; the bots say `bye` and leave.

| Mode | What the bots do | Tests |
| --- | --- | --- |
| `walk`, `run`, `sprint` | Go round a circle at that gait | animations, interpolation |
| `idle` | Stand on a ring | nametags, blips, the player list |
| `drive` | Pairs: one drives a circle, the other rides as passenger; drivers send colour, plate, lights, steering and wheel speed ([vehicles.md](vehicles.md)) | vehicles, shared vehicles, `/tp` to a driver |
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

## Realistic movement: record and replay

The built-in modes (`walk`, `run`, `drive`, ...) move bots on flat circles around a point. They know nothing about the
map: height is constant, so on slopes the ghosts float or sink, they cut through walls and cars, and cars turn on
the spot. They are good for load, chat and combat tests, not for judging how movement looks.

To get believable movement, record a real route and let the bots replay it. The route comes from real play, so it
follows the streets, the ground height and the real driving.

```
pnpm bots --server play.example.com --record route.json --near YourName --seconds 120
pnpm bots --server play.example.com --replay route.json --count 20
```

While recording, play normally on that server: run, drive, jump. Stop with Ctrl+C or `--seconds`. Samples are taken
about every 33 ms and only while you change position, heading or action. On replay every bot plays the whole route in a
loop, each starting at a different point of it, so they are spread along the route. A recorded ride as a passenger is
replayed as the driver of its own car. At the end of the loop a bot jumps back to the start, so record a route that ends
near where it began.
