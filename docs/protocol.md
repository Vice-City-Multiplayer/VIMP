# Protocol (v1)

JSON in UDP datagrams, default port 7788. Every message has a `t` (type). The source of truth is
`packages/shared/contracts/src/wire/messages.ts`; `packages/apps/mod/src/proto.rs` mirrors it.

## Client → server

| `t` | Fields | When |
|---|---|---|
| `hello` | `v` (protocol version), `name`, `pw?` | every second until `welcome` |
| `st` | `s` (sequence), `st` (state) | 15 Hz |
| `ping` | `c` (client clock, ms) | every 2 s |
| `bye` | | on disconnect |
| `info` | `n?` (nonce) | launchers and master lists |
| `chat` | `text` (1–120 characters, no control characters) | the player presses Enter in the chat; a line starting with `/` that the mod does not handle itself is a server command |

A state:

```json
{ "p": [x, y, z], "h": 90.0, "m": "<ped model, hex>", "a": "run", "sp": 4.2,
  "veh": { "m": "<vehicle model, hex>", "p": [x, y, z], "r": [pitch, roll, yaw], "o": 3, "s": 0 } }
```

`veh` is left out on foot. Every field below is optional; clients and servers without them keep working.

- `a`: on foot, what the player is doing: `idle`, `walk`, `run`, `sprint`, `jump`, `fall`, `swim` or `climb`.
  Ghosts with an `a` are walked by the game toward their position and only teleported past 3 m; without it they are
  placed every frame.
- `sp`: on foot, the player's speed in m/s (0–1000).
- `veh.s`: the seat, `-1` for the driver, `0` and up for passengers (at most 15).
- `veh.o`: the id of the player whose ghost vehicle the player sits in as a passenger. Other clients put this player
  into that player's vehicle at seat `s` instead of spawning a car; when `o` is the receiver's own id, into the
  receiver's vehicle.

## Server → client

| `t` | Fields |
|---|---|
| `welcome` | `id`, `server` (name), `motd`, `spawn?` (`{ p, h }`: where the player starts and respawns) |
| `deny` | `reason`, an English sentence shown to the player |
| `snap` | `pl`: `{ id, n, ...state }` of the nearest other players, at most six per datagram (see below) |
| `join` / `left` | `id`, `name` |
| `pong` | `c`, as the client sent it |
| `info` | `n`, `name`, `desc`, `players`, `max`, `ver`, `proto`, `pw`, `names`, `res?` (server mods, only when > 0), `need?` (the lowest VIMP version that may join, `x.y.z`) |
| `chat` | `id`, `name`, `text`: sent to every player, the sender too |
| `world` | `clock?` (seconds since midnight), `rate` (game seconds per real second, `0` holds the time), `weather?` (a weather type name): right after `welcome` and every 5 s, only when server.json has a `world` |
| `sys` | `text`: a system line, shown in the chat in the system color; older mods ignore it |

## Rules

- A player silent for 10 s is dropped. Each player may send 60 messages a second.
- States with coordinates outside ±100000, non-hex models, an unknown `a`, a seat outside −1–15 or unknown shapes are
  dropped.
- Repeated names get a suffix: `Ana`, `ana#2`.
- `world` comes from server.json, e.g. `"world": { "time": "21:30", "speed": 30, "weather": "RAIN" }`: `time` is
  `HH:MM` (the clock starts there when the server starts), `speed` is game minutes per real minute (`0` or left out holds
  the time, `30` is the game's own pace), `weather` is a weather type name (letters, digits, `_`). A missing or `null`
  `time` or `weather` is left to the game. The plugin applies it every frame while connected, so menus cannot change it,
  and gives the clock and weather back to the game when the player leaves or the connection drops. A missing `clock` or
  `weather` is left alone; older plugins ignore the message.
- A player may chat once every 750 ms; faster lines are dropped. Names and chat with control characters are dropped.
- Clients ignore message types they do not know, and fields they do not know.

## Server commands

A `chat` whose text starts with `/` is never relayed: the server runs it and answers with `sys` lines. The mod keeps
`/pos`, `/spawn`, `/tp` and `/help` to itself and sends any other slash command. Right after the first `welcome` the server
sends `sys` lines listing its commands; an unknown command gets the same list.

`/tp <name or id>` is local too: it matches a player by exact name, id, or a unique name prefix (any case). If that
player is in a vehicle with a free passenger seat, the mod seats you there; otherwise it moves you (and the vehicle
you drive) next to them.

- `/vote-kick <name or id>` starts a vote against a player, or agrees with the running one. One vote runs at a time and
  needs at least three players. It passes with a majority of the players other than the target, at least two votes,
  within 60 s; the target gets `deny` `kicked by vote`, is dropped, and new `hello`s from its host are refused for 15
  minutes. A player may start a vote once every 2 minutes. Every step is a `sys` line to everyone, e.g.
  `Ana wants to kick Bo (1/3). Type /vote-kick Bo to agree.`

## Versions

`need` in `info` is `MINIMUM_VIMP_VERSION` (`packages/shared/contracts/src/wire/version.ts`, 0.5.0) or the `need` in
`server.json` when that is higher. The launcher marks a server whose `need` is above its own version and refuses to
join it with `426 Game::UpdateVIMP`. A server without `need` takes any version.

## Master list (HTTP, Readable)

- `POST /listings` `{ "port": 7788, "host"?: "play.example.com" }`: the address is `host`, or the connection's
  address when `host` is missing; the master asks the server for `info`
  over UDP before listing it. `502 Listing::Unreachable` when it does not answer, `429 Listing::TooManyFromAddress`
  past eight servers per address.
- `GET /listings` → `{ "data": [{ "address", "name", "desc", "players", "max", "version", "locked", "seenAt" }] }`,
  only servers seen in the last 90 s.

## Server mods (HTTP on the game port, TCP)

Only served when the server's `resources` folder has at least one resource; `info` carries `res`, their count.

- `GET /resources`: `{ "resources": [{ "name", "version", "files": [{ "path", "sha256", "size" }] }] }`.
- `GET /resources/<name>/<path>`: one listed file; anything else is `404`.

The launcher hashes the list, asks the player to accept it once per hash, downloads files into
`%APPDATA%\VIMP\resources\<sha256>` (checked against the digest) and copies them into `VODKA\mods` with the game
closed. The player's other `.asi` files move to `mods\.vimp-disabled` and come back when the game closes or the player
leaves; `mods\VIMP\mods-state.json` records what moved.

## Player limits and interest

A server takes up to 2000 players (`max` in `server.json`). Each player gets the 32 nearest others in every snapshot
(15 Hz) and the next 32 every third one (5 Hz), found on a 200 m grid up to about 1 km away; who is nearest is
refreshed every 5 ticks. Players further away are not sent, so a client never draws more than 64 others. `info`
lists the first 64 names; `players` is the full count.

Snapshots stay within about 2000 datagrams per tick (30 000 a second). With more than 200 players each one gets
fewer others (24 at 500, 12 at 1000), and past 1000 players each gets them every other tick (7.5 Hz). Above 100
players the server stops sending `join` and `left` to everyone. Measured on the 8-core VPS: 2000 bots in one spot
for 30 s with no timeouts, the server using one full core.

## Combat, actions and UI (0.9, in progress)

New optional `PlayerState` fields: `hp` and `ar` (health and armour, 0 to 1000), `w` (held weapon hash, hex), `dead`,
`aim` (the point the player aims at, while aiming) and `fire` (fired since the last state).

| Client sends | Meaning |
| --- | --- |
| `hit` `{ id, w, dmg, head? }` | My game saw my shot or blow hurt player `id`'s ghost. The server checks it and forwards it. |
| `dead` `{ by?, w? }` | I died, killed by player `by` with weapon `w` if known. |
| `uie` `{ id, item?, closed? }` | The player picked `item` in UI menu `id`, or closed it. |

| Server sends | Meaning |
| --- | --- |
| `dmg` `{ by, w, dmg, head? }` | To the victim: apply this damage in your game. |
| `kill` `{ id, by?, w? }` | To everyone: player `id` died. |
| `act` `{ a, ... }` | Do something to the local player: `notify`, `tp`, `health`, `weapon`, `strip`, `freeze`, `vehicle`, `revive`, `kill`. Server scripts send these. |
| `ui` `{ op: 'set', id, el }`, `{ op: 'del', id }`, `{ op: 'clear' }` | Show, replace or remove a script UI element: `text`, `rect`, `bar`, `menu` or `toast`. Coordinates are fractions of the screen; colours are `RRGGBBAA` hex. |

The types live in `packages/shared/contracts/src/wire/messages.ts`. Clients ignore what they don't know, so old mods
keep working on new servers.

### Client behaviour: UI

- The mod keeps at most 64 UI elements, unique by `id`. A `set` with a known `id` replaces it; a `set` that would exceed
  64 is dropped. `clear`, a new `welcome` and leaving the server remove everything.
- The mod validates every `set` and drops the whole element if any field is out of range (see `docs/scripting-ui.md`).
  Text is stripped of control characters and cut to 240 characters.
- Toasts stack at the top right (newest at the bottom, at most 6 shown), fade in and out, and disappear after `ms`.
- A `menu` is interactive. While one is open, Up, Down, Enter and Esc go to it and not to the game (the game and the
  chat keep every other key; with the chat open the menu gets nothing). The newest menu has the keys. Up and Down wrap.
  Enter sends `uie { id, item }` and removes the menu locally; Esc sends `uie { id, closed: true }` and removes it.
  The server may show a new menu in answer.
- `/ui-test` (local, listed in `/help`) shows a demo menu, a bar and a toast without a server script.
- The built-in HUD: the `VIMP` mark at the bottom, ping and player count at the top right, a 10-line chat that wraps
  long lines, Shift for the player table, T to chat.
# Protocol (v1)

JSON in UDP datagrams, default port 7788. Every message has a `t` (type). The source of truth is
`packages/shared/contracts/src/wire/messages.ts`; `packages/apps/mod/src/proto.rs` mirrors it.

## Client → server

| `t` | Fields | When |
|---|---|---|
| `hello` | `v` (protocol version), `name`, `pw?` | every second until `welcome` |
| `st` | `s` (sequence), `st` (state) | 15 Hz |
| `ping` | `c` (client clock, ms) | every 2 s |
| `bye` | | on disconnect |
| `info` | `n?` (nonce) | launchers and master lists |
| `chat` | `text` (1–120 characters, no control characters) | the player presses Enter in the chat; a line starting with `/` that the mod does not handle itself is a server command |

A state:

```json
{ "p": [x, y, z], "h": 90.0, "m": "<ped model, hex>", "a": "run", "sp": 4.2,
  "veh": { "m": "<vehicle model, hex>", "p": [x, y, z], "r": [pitch, roll, yaw], "o": 3, "s": 0 } }
```

`veh` is left out on foot. Every field below is optional; clients and servers without them keep working.

- `a`: on foot, what the player is doing: `idle`, `walk`, `run`, `sprint`, `jump`, `fall`, `swim` or `climb`.
  Ghosts with an `a` are walked by the game toward their position and only teleported past 3 m; without it they are
  placed every frame.
- `sp`: on foot, the player's speed in m/s (0–1000).
- `veh.s`: the seat, `-1` for the driver, `0` and up for passengers (at most 15).
- `veh.o`: the id of the player whose ghost vehicle the player sits in as a passenger. Other clients put this player
  into that player's vehicle at seat `s` instead of spawning a car; when `o` is the receiver's own id, into the
  receiver's vehicle.

## Server → client

| `t` | Fields |
|---|---|
| `welcome` | `id`, `server` (name), `motd`, `spawn?` (`{ p, h }`: where the player starts and respawns) |
| `deny` | `reason`, an English sentence shown to the player |
| `snap` | `pl`: `{ id, n, ...state }` of the nearest other players, at most six per datagram (see below) |
| `join` / `left` | `id`, `name` |
| `pong` | `c`, as the client sent it |
| `info` | `n`, `name`, `desc`, `players`, `max`, `ver`, `proto`, `pw`, `names`, `res?` (server mods, only when > 0), `need?` (the lowest VIMP version that may join, `x.y.z`) |
| `chat` | `id`, `name`, `text`: sent to every player, the sender too |
| `world` | `clock?` (seconds since midnight), `rate` (game seconds per real second, `0` holds the time), `weather?` (a weather type name): right after `welcome` and every 5 s, only when server.json has a `world` |
| `sys` | `text`: a system line, shown in the chat in the system color; older mods ignore it |

## Rules

- A player silent for 10 s is dropped. Each player may send 60 messages a second.
- States with coordinates outside ±100000, non-hex models, an unknown `a`, a seat outside −1–15 or unknown shapes are
  dropped.
- Repeated names get a suffix: `Ana`, `ana#2`.
- `world` comes from server.json, e.g. `"world": { "time": "21:30", "speed": 30, "weather": "RAIN" }`: `time` is
  `HH:MM` (the clock starts there when the server starts), `speed` is game minutes per real minute (`0` or left out holds
  the time, `30` is the game's own pace), `weather` is a weather type name (letters, digits, `_`). A missing or `null`
  `time` or `weather` is left to the game. The plugin applies it every frame while connected, so menus cannot change it,
  and gives the clock and weather back to the game when the player leaves or the connection drops. A missing `clock` or
  `weather` is left alone; older plugins ignore the message.
- A player may chat once every 750 ms; faster lines are dropped. Names and chat with control characters are dropped.
- Clients ignore message types they do not know, and fields they do not know.

## Server commands

A `chat` whose text starts with `/` is never relayed: the server runs it and answers with `sys` lines. The mod keeps
`/pos`, `/spawn`, `/tp` and `/help` to itself and sends any other slash command. Right after the first `welcome` the server
sends `sys` lines listing its commands; an unknown command gets the same list.

`/tp <name or id>` is local too: it matches a player by exact name, id, or a unique name prefix (any case). If that
player is in a vehicle with a free passenger seat, the mod seats you there; otherwise it moves you (and the vehicle
you drive) next to them.

- `/vote-kick <name or id>` starts a vote against a player, or agrees with the running one. One vote runs at a time and
  needs at least three players. It passes with a majority of the players other than the target, at least two votes,
  within 60 s; the target gets `deny` `kicked by vote`, is dropped, and new `hello`s from its host are refused for 15
  minutes. A player may start a vote once every 2 minutes. Every step is a `sys` line to everyone, e.g.
  `Ana wants to kick Bo (1/3). Type /vote-kick Bo to agree.`

## Versions

`need` in `info` is `MINIMUM_VIMP_VERSION` (`packages/shared/contracts/src/wire/version.ts`, 0.5.0) or the `need` in
`server.json` when that is higher. The launcher marks a server whose `need` is above its own version and refuses to
join it with `426 Game::UpdateVIMP`. A server without `need` takes any version.

## Master list (HTTP, Readable)

- `POST /listings` `{ "port": 7788, "host"?: "play.example.com" }`: the address is `host`, or the connection's
  address when `host` is missing; the master asks the server for `info`
  over UDP before listing it. `502 Listing::Unreachable` when it does not answer, `429 Listing::TooManyFromAddress`
  past eight servers per address.
- `GET /listings` → `{ "data": [{ "address", "name", "desc", "players", "max", "version", "locked", "seenAt" }] }`,
  only servers seen in the last 90 s.

## Server mods (HTTP on the game port, TCP)

Only served when the server's `resources` folder has at least one resource; `info` carries `res`, their count.

- `GET /resources`: `{ "resources": [{ "name", "version", "files": [{ "path", "sha256", "size" }] }] }`.
- `GET /resources/<name>/<path>`: one listed file; anything else is `404`.

The launcher hashes the list, asks the player to accept it once per hash, downloads files into
`%APPDATA%\VIMP\resources\<sha256>` (checked against the digest) and copies them into `VODKA\mods` with the game
closed. The player's other `.asi` files move to `mods\.vimp-disabled` and come back when the game closes or the player
leaves; `mods\VIMP\mods-state.json` records what moved.

## Player limits and interest

A server takes up to 2000 players (`max` in `server.json`). Each player gets the 32 nearest others in every snapshot
(15 Hz) and the next 32 every third one (5 Hz), found on a 200 m grid up to about 1 km away; who is nearest is
refreshed every 5 ticks. Players further away are not sent, so a client never draws more than 64 others. `info`
lists the first 64 names; `players` is the full count.

Snapshots stay within about 2000 datagrams per tick (30 000 a second). With more than 200 players each one gets
fewer others (24 at 500, 12 at 1000), and past 1000 players each gets them every other tick (7.5 Hz). Above 100
players the server stops sending `join` and `left` to everyone. Measured on the 8-core VPS: 2000 bots in one spot
for 30 s with no timeouts, the server using one full core.

## Combat, actions and UI (0.9)

New optional `PlayerState` fields: `hp` and `ar` (health and armour, 0 to 1000), `w` (held weapon hash, hex), `dead`,
`aim` (the point the player aims at, while aiming) and `fire` (fired since the last state).

| Client sends | Meaning |
| --- | --- |
| `hit` `{ id, w, dmg, head? }` | My game saw my shot or blow hurt player `id`'s ghost. The server checks it and forwards it. |
| `dead` `{ by?, w? }` | I died, killed by player `by` with weapon `w` if known. |
| `uie` `{ id, item?, closed? }` | The player picked `item` in UI menu `id`, or closed it. |

| Server sends | Meaning |
| --- | --- |
| `dmg` `{ by, w, dmg, head? }` | To the victim: apply this damage in your game. |
| `kill` `{ id, by?, w? }` | To everyone: player `id` died. |
| `act` `{ a, ... }` | Do something to the local player: `notify`, `tp`, `health`, `weapon`, `strip`, `freeze`, `vehicle`, `revive`, `kill`. Server scripts send these. |
| `ui` `{ op: 'set', id, el }`, `{ op: 'del', id }`, `{ op: 'clear' }` | Show, replace or remove a script UI element: `text`, `rect`, `bar`, `menu` or `toast`. Coordinates are fractions of the screen; colours are `RRGGBBAA` hex. |

What the server enforces:

- A state's `hp`, `ar`, `w` are remembered per player. A `hit` is dropped unless the attacker is alive, is not the victim,
  has sent a state, the victim exists, is alive and has sent a state, `dmg` is at most 200, the two last known positions
  are within 400 m, the attacker has spent fewer than 30 hits in the last second and `pvp` is not `false` in
  `server.json`. A script may still cancel it; otherwise `dmg` goes to the victim only.
- `dead` marks the player dead once: repeats are ignored until a state at least one second later shows the player alive
  (`dead` not true and `hp` missing or above 0). `kill` goes to everyone, or only to the victim and the killer when more
  than 100 players are connected. `by` is kept only when it names another connected player. Kills and deaths are counted.
- Dead players stay in snapshots with `dead: true`.
- `act`, `ui` and the extra `sys` lines come from server scripts only; clients cannot send them.

The types live in `packages/shared/contracts/src/wire/messages.ts`. Clients ignore what they don't know, so old mods
keep working on new servers.
