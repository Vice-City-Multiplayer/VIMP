# Server scripting

A resource can carry JavaScript that runs on the server, in the style of FiveM and MTA resources. Scripts react to
players (join, chat, commands, hits, deaths, UI), change the world and drive each player (teleport, weapons, health,
vehicles, on-screen UI). They never reach the client: only the results do.

Everything lives in `packages/apps/server/src/modules/scripting`. It depends on a small `RelayHost` interface
(`contracts/host.ts`), not on `GameServer`.

## A resource

A resource is a folder under the server's `resources/` directory, the same folders that ship mods to players.

```
resources/
  deathmatch/
    resource.json
    main.js
    config.json
```

`resource.json`:

```json
{
    "version": "1.0.0",
    "description": "Free for all",
    "author": "you",
    "server": ["main.js", "lib/score.js"],
    "tickRate": 5
}
```

| Field | Meaning |
|---|---|
| `version` | the mod version clients see (unchanged) |
| `description`, `author` | free text, at most 200 characters |
| `server` | server scripts, relative `.js` paths, at most 32, run in this order in one shared scope |
| `tickRate` | `tick` events per second for this resource, 0 to 60; omitted uses the server default (5, 0 disables) |

Rules:

- Files listed in `server` are never sent to players: they are left out of the client manifest and the HTTP route.
  When a resource has `server`, its `config.json` is hidden from clients as well. A resource that only has scripts does
  not appear in the client manifest at all.
- A resource can mix both: client files (an `.asi`, configs) and server scripts.
- A broken `resource.json` (bad JSON, unknown file, wrong type) is reported in the log and the resource is skipped;
  nothing is thrown and other resources keep running.

## Running

Each resource runs in its own `node:worker_threads` Worker, so a script can never freeze the relay.

- Every call into a script (an event, a timer, the load) has a time limit, 1 s by default. A script that exceeds it
  (`for(;;){}`, a promise loop) is terminated and the resource is marked failed in the log. Other resources and the
  relay carry on. A worker that stops answering for 5 s is terminated as well.
- A handler that throws is logged and skipped; the resource keeps running.
- The heap is capped at 128 MB per resource, and a resource may make 2000 API calls a second; the rest are dropped.
- `setTimeout`, `setInterval`, `clearTimeout` and `clearInterval` are available. They are tracked per resource and
  cleared when it stops. Intervals run at most every 10 ms, and a resource may hold 256 timers.

Server console commands (type them in the terminal running the server):

```
resources            list scripted resources and their state
start <name>         start a resource
stop <name>          stop it (runs resourceStop first, clears timers)
restart <name>
refresh              start resources that were added to the folder
tunables             every tunable value (tunables reload re-reads the file)
tunable get <key>    one tunable
tunable set <key> <json>
```

## Security model

- Scripts run in a fresh `vm` context inside the worker with a null-prototype global. They get `vimp`, `console`, the
  timers and the standard JavaScript built-ins, nothing else: no `require`, `import`, `process`, `Buffer`, `fs`, `net`,
  `fetch`. `eval` and `new Function` are disabled, and `Error` is frozen.
- The API is created inside the context; it talks to the host only through one function that carries JSON strings.
  Every call is checked by the server against the wire types before it reaches a player (health ranges, text length,
  UI element shapes). Invalid calls are logged and dropped.
- This stops accidents and casual abuse. `node:vm` is not a hardened sandbox against a determined attacker, so only run
  scripts you trust or have read, as you would with any server mod.

## API

Globals: `vimp`, `console` (`log`, `info`, `warn`, `error`, `debug`, written to the server log with the resource
name), and the four timer functions.

### Events

`vimp.on(event, handler)` and `vimp.off(event, handler)`. A `cancel` function is the last argument of the two
cancellable events: call it to stop the default handling. Cancelling is synchronous: a handler that cancels after an
`await` or a timer is too late.

| Event | Handler arguments |
|---|---|
| `playerJoin` | `(player)` |
| `playerLeave` | `(player, why)` |
| `playerChat` | `(player, text, cancel)`; cancel hides the message |
| `playerCommand` | `(player, name, args, cancel)`; `name` is lower case without the slash, `args` an array of words |
| `playerHit` | `(attacker, victim, weapon, damage, head)`; `attacker` can be `null` |
| `playerDeath` | `(victim, killer, weapon)`; `killer` and `weapon` can be `null` |
| `playerUiEvent` | `(player, id, item, closed)`; `item` is the chosen menu index, `null` when closed |
| `entityCreated` | `(entity)` |
| `entityDestroyed` | `(entity)`; `entity.destroyed` is `true` |
| `ownerChanged` | `(entity, owner, previous)`: the player who simulates the entity now and before; either can be `null` |
| `tick` | `(dt)` in milliseconds since the previous tick; at most one is in flight per resource |
| `resourceStart` | `(name)` for every resource that starts, itself included |
| `resourceStop` | `(name)` before a resource stops, itself included |
| `tunablesChanged` | `(keys)`: the dotted keys of `tunables.json` that changed, see [tunables.md](tunables.md); cannot be raised with `vimp.emit` |
| any other name | custom events raised with `vimp.emit` |

### Calls

| Call | Does |
|---|---|
| `vimp.resource.name` | the name of this resource |
| `vimp.registerCommand(name, handler, { help })` | adds `/name`; `handler(player, args, name)`; listed in /help and in the join hints; the command is not passed on to the server's own handling |
| `vimp.players()` | every connected player |
| `vimp.getPlayer(idOrName)` | by id, exact name, or unique name prefix (case-insensitive); `undefined` if none |
| `vimp.createVehicle(model, position, heading?, opts?)` | a networked vehicle owned by the server, simulated by the nearest player; returns an entity; `opts.fixed` keeps it where it is with no owner |
| `vimp.createObject(model, position, heading?, opts?)`, `vimp.createPed(...)` | the same for objects and peds |
| `vimp.getEntity(id)`, `vimp.entities()` | entities this resource knows about |
| `vimp.broadcast(text)` | chat line to everyone |
| `vimp.setTime('HH:MM', speed)` | set the world clock; `speed` is game seconds per real second |
| `vimp.setWeather(name)` | set the weather |
| `vimp.emit(name, ...args)` | event for every resource (JSON-serialisable args); built-in event names are refused |
| `vimp.getConfig(resourceName?)` | the parsed `config.json` of this or another resource, or `null` |
| `vimp.storage.get/set/delete/keys` | key-value store, JSON values, saved to `data/<resource>.json` next to `resources/`; 1 MB per resource |
| `vimp.tunables.get(key, fallback)`, `all()`, `set(key, value)` | server-wide balance values from `tunables.json`, hot reloaded, see [tunables.md](tunables.md) |

### Player objects

Properties are refreshed with every event and with each `tick`; read them again instead of keeping a copy. Objects of
players who left stop updating.

| Property | Value |
|---|---|
| `id`, `name` | |
| `position` | `[x, y, z]` or `null` before the first state |
| `heading`, `model` | degrees, model hash string |
| `health`, `armour`, `weapon`, `dead` | `weapon` is the equipped weapon hash or `null` |
| `vehicle` | `null` or `{ model, position, seat, owner, occupants, colour, rgb, plate, bodyHealth, engineHealth, engineOn, lights, doors, brokenDoors, brokenWindows, burstTyres }`, read-only, see [vehicles.md](vehicles.md) |
| `look` | `{ m, c, p }` as the player last reported it, or `null` (see [appearance.md](appearance.md)) |

| Method | Does |
|---|---|
| `message(text)` | system chat line for this player |
| `notify(text)` | on-screen notification |
| `teleport(x, y, z, heading?)` | |
| `setHealth(hp)`, `setArmour(ar)` | |
| `giveWeapon(hash, ammo = 100)` | hash as a number or a hex string; equips it |
| `removeWeapons()` | |
| `freeze(on = true)` | |
| `spawnVehicle(model, position?, heading?)` | |
| `vehicleSet({ colour, rgb, plate, bodyHealth, engineHealth, engineOn, lights, doors, brokenDoors, brokenWindows, burstTyres, livery, fix })` | changes the vehicle the player drives or rides in; every key is optional, see [vehicles.md](vehicles.md) |
| `revive(position?, heading?)` | |
| `kill()` | |
| `setLook({ m, c, p })` | forces the player's look: model hash, component pairs, prop pairs (see [appearance.md](appearance.md)) |
| `getLook()` | a copy of `player.look` or `null` |
| `setModel(hash)` | forces a ped model and clears components and props |
| `kick(reason)` | |
| `ui.set(id, element)`, `ui.remove(id)`, `ui.clear()` | on-screen elements, see [scripting-ui.md](scripting-ui.md) |
| `ui.menu(id, title, items, selected?)` | a selectable menu; choices arrive as `playerUiEvent` |
| `ui.toast(text, ms?, color?)` | a short message (id `toast`) |

### Entity objects

Created with the calls above and removed when their resource stops (at most 1000 per server). See [netcode.md](netcode.md).

| Property or method | Value |
|---|---|
| `id`, `type` (`veh`, `obj`, `ped`), `model` | |
| `position`, `heading` | refreshed with every tick and event |
| `owner` | the player who simulates it, or `null` |
| `destroyed` | `true` once destroyed |
| `setPosition(x, y, z, heading?)` | moves it for everyone; the owner is told to teleport it |
| `destroy()` | removes it for everyone |

Model and weapon hashes are the hex keys used on the wire (`docs/protocol.md`).

## Examples

`examples/resources/hello` welcomes players and adds `/pos`. `examples/resources/deathmatch` counts kills, draws a
scoreboard, respawns the dead after 3 s with a weapon and adds `/heal`. Copy either folder into your server's
`resources/` and start the server.
`examples/resources/race` (checkpoint races, [resources-race.md](resources-race.md)) and `examples/resources/arena` (PvP,
[resources-arena.md](resources-arena.md)) are larger examples.

Balance numbers of the example resources can be changed while the server runs through a `tunables.json` file, see
[tunables.md](tunables.md); `vimp.tunables.get(key, fallback)` reads them and `tunablesChanged` tells scripts what moved.

Four larger examples work together: `economy` ([resources-economy.md](resources-economy.md)), `shop`
([resources-shop.md](resources-shop.md)), `events` ([resources-events.md](resources-events.md)) and `world`
([resources-world.md](resources-world.md)).

```js
vimp.on('playerChat', (player, text, cancel) => {
    if(text.includes('spoiler')){
        cancel();
        player.message('Please keep spoilers out of chat.');
    }
});

vimp.registerCommand('tp', (player, args) => {
    const target = vimp.getPlayer(args[0] || '');
    if(target === undefined || target.position === null) return player.message('Usage: /tp <player>');
    player.teleport(...target.position);
}, { help: 'teleport to a player' });
```

## Wiring (for maintainers)

`createScripting(host, resourcesDir, log, options?)` returns a `Scripting`; `await scripting.start()` starts every
resource that has `server` scripts and subscribes to `host.onEvent`. `server.ts` calls `bootScripting`, which does
nothing when no resource has scripts. The game server must expose `relayHost` (a `RelayHost`): `players`, `player`,
`sendAction`, `sendUi`, `broadcastChat`, `systemMessage`, `kick`, `setWorld`, `onEvent`, `registerCommand`, and
optionally `unregisterCommand`, `createEntity`, `destroyEntity`, `moveEntity`, `destroyEntitiesBy` and `entities` (without them entity calls do nothing). For `chat` and `command` events the listener returns a promise of `true` when a script
cancelled or handled it; the host waits for it (500 ms at most) before applying the default.

The gamemode examples `derby`, `ctf`, `hideseek`, `freeroam` and `timetrial` are documented in
[resources-derby.md](resources-derby.md), [resources-ctf.md](resources-ctf.md),
[resources-hideseek.md](resources-hideseek.md), [resources-freeroam.md](resources-freeroam.md) and
[resources-timetrial.md](resources-timetrial.md). Each runs alone as the only gamemode of a server.

`createScripting` takes `tunablesFile` in its options (default `tunables.json` next to the `resources/` folder; an empty
string turns tunables off). `server.ts` passes the file next to `server.json`. The file, the watcher and the atomic
write live in `services/Tunables.ts`; the script side only gets `vimp.tunables` and the `tunable` op (typed in
`contracts/ops.ts`).
