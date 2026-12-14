# Tunables

Tunables are server-side balance values, like the tunables of the real online game: a file of numbers, strings and
booleans that you change while the server runs. Nothing is updated or restarted. Resources read them with
`vimp.tunables.get(key, fallback)`, and a `tunablesChanged` event tells the running ones what moved.

Code: `packages/apps/server/src/modules/scripting/services/Tunables.ts` (file, watcher, atomic write) and
`tunableTree.ts` (parsing and limits). The resource side is in `services/sandbox/contextSource.ts`.

## The file

`tunables.json` sits next to `server.json`. Without it every resource uses its own `config.json` values, so a server
with no file behaves exactly as before. `examples/tunables.json` lists every key the example resources read, with the
values of their `config.json` files; copy it and keep only the lines you want to change.

```json
{
    "economy": { "startMoney": 750, "payMax": 50000 },
    "arena": { "rewards": { "kill": 250 }, "killsToWin": 30 },
    "race.prizes": [{ "amount": 8000, "xp": 400 }, { "amount": 4000, "xp": 200 }]
}
```

- Nested objects and flat dotted keys mean the same thing: `{"economy": {"payMax": 1}}` is `economy.payMax`. When you
  save through `set`, an existing flat key is kept flat and anything else is written nested.
- A value is a number (finite), a string (up to 1000 characters), a boolean, or an array of those (up to 256 items;
  arrays may hold arrays and plain objects, which is how `race.prizes` is a list of `{ amount, xp }`). `null` is not
  allowed.
- A key is letters, digits, `_` and `-`, joined by dots, at most 128 characters (`__proto__`, `constructor` and
  `prototype` are refused). At most 2000 values, and the file at most 256 KB.
- By convention a resource keeps its values under its own name: `<resource>.<key>`. Nothing enforces it, any script can
  read any key (see the trust note below).

## Hot reload

The server watches the folder of the file (`fs.watch`, waits 100 ms after the last change). On a change it reads the
file again and checks every key and value:

- Valid: the new values replace the old ones, the server log shows `tunables: 2 changed (a.b, c.d)` and every running
  resource gets `tunablesChanged`.
- Broken (bad JSON, a bad key, a `null`, too big): the problem is logged once and **the previous values stay**. A file
  that looks broken or missing is looked at once more after 250 ms, because editors and copy tools can be caught half
  way. Fixing the file loads it.
- Deleted: after the same second look the values are dropped and every resource goes back to its `config.json`
  numbers, with `tunablesChanged` listing the keys that had been set.
- Created after the server started: picked up the same way.

If the platform cannot watch the folder the server says so; `tunables reload` on the console reads the file by hand.

## Script API

| Call | Does |
|---|---|
| `vimp.tunables.get(key, fallback)` | the value of a dotted key, or `fallback` when it is not set. Arrays are copied. |
| `vimp.tunables.all()` | every value as a flat object `{ "economy.payMax": 50000, ... }`, a copy |
| `vimp.tunables.set(key, value)` | writes the value into `tunables.json` (atomically: a temporary file, then a rename). Throws a `TypeError` for a bad key or value. |

`set` changes the value for the calling script at once; the file is written by the server, which then sends
`tunablesChanged` to every resource, the caller included. The server refuses the write (and logs it, giving the script
its real values back) when the file on disk is currently broken, when the key points into a value instead of a group,
or when more than 20 writes happen in a second. Staff resources use it, see `tunables-admin` below.

Event:

```js
vimp.on('tunablesChanged', (keys) => {
    // keys: the dotted keys that were added, changed or removed, sorted
    if(keys.includes('arena.killsToWin')) checkTheScore();
});
```

`tunablesChanged` is a built-in event: scripts cannot raise it with `vimp.emit`. Read tunables at the moment you use
them instead of keeping a copy, then you only need the event for things that were started already (a timer, the
length of a running phase, a score target).

```js
const killReward = () => vimp.tunables.get('economy.killReward', cfg.killReward);
```

## Console

```
tunables                    every value, sorted
tunables reload             read the file now
tunable get <key>           one value
tunable set <key> <json>    write one value, e.g.  tunable set economy.payMax 50000
                                                   tunable set events.hunt.enabled false
```

## In game: tunables-admin

`examples/resources/tunables-admin` adds `/tunable` for staff:

```
/tunable list [prefix]        values, 12 lines at a time (listLines in config.json)
/tunable get <key>
/tunable set <key> <json>     /tunable set economy.payMax 50000      /tunable set world.weather.types.RAIN 0
```

Roles come from `config.json` (`list` and `get`: `admin` and `mod`, `set`: `admin`). Permissions use the handshake
of [resources-world.md](resources-world.md): the resource emits `admin:isStaff(requestId, name)` and waits up to 500 ms
(`handshakeMs`) for `admin:staff(requestId, name, role)`; no answer, a wrong role or no role means no. Input is checked
before the handshake, so a bad key never reaches the admin resource. Every successful `set` is written to the server
log with the player's name.

## Keys read by the example resources

Every key is optional; the fallback is the `config.json` value of the resource (or its built-in default).

| Resource | Keys (prefix `<resource>.`) | Notes |
|---|---|---|
| `economy` | `startMoney`, `xpBase`, `payMin`, `payMax` | `payMin` and `payMax` also exist in `config.json`; `/pay` outside them is refused. A new `xpBase` redraws the HUDs. |
| `race` | `lobbyMs`, `finishTimeoutMs`, `minPlayersForPrize`, `prizes` | `prizes` is a list of up to 3 `{ amount, xp }`, read when a racer finishes |
| `arena` | `ammo`, `respawnMs`, `spawnProtectionMs`, `roundEndMs`, `rewards.kill`, `rewards.killXp`, `rewards.streakBonus`, `rewards.win`, `rewards.winXp`, `killsToWin`, `winScore`, `pointsPerTick` | lowering `killsToWin` or `winScore` ends a running round that already meets it |
| `events` | `loot.enabled`, `loot.minPlayers`, `loot.intervalMs`, `loot.lifetimeMs`, `loot.radius`, `loot.money`, `loot.xp`, and `hunt.enabled`, `hunt.minPlayers`, `hunt.intervalMs`, `hunt.durationMs`, `hunt.pingMs`, `hunt.killMoney`, `hunt.killXp`, `hunt.surviveMoney`, `hunt.surviveXp` | ranges are `[min, max]`. Changing `enabled` or `intervalMs` restarts that event's wait at once. |
| `world` | `time.daySpeed`, `time.nightSpeed`, `weather.minMs`, `weather.maxMs`, `weather.types.<NAME>` | the clock is set again at the new speed; a type weight is laid over the `config.json` weights (0 removes a type) and the weather timer restarts |
| `freeroam` | `maxSpeed`, and for `taxi`, `delivery`, `mechanic` every number of the job: `taxi.base`, `taxi.perMeter`, `taxi.maxPay`, `taxi.xp`, `taxi.cooldownMs`, `delivery.*`, `mechanic.fee`, `mechanic.xp`, ... | read when a trip is paid |
| `derby`, `ctf`, `hideseek` | every number and boolean of the config (`minPlayers`, `lobbyMs`, `countdownMs`, `roundMaxMs`, `resultsMs`, `capturesToWin`, `headStartMs`, `roundMs`, ...) and `reward.<name>` as `[money, xp]` | a changed length of the running phase (`lobbyMs`, `countdownMs`, `headStartMs`, ...) moves its time left by the difference |
| `timetrial` | `countdownMs`, `timeoutMs`, `zTolerance`, `reward.finish`, `reward.personalBest`, `reward.globalBest` | |

A tunable of the wrong type is ignored and the fallback is used (a number must be a finite number of at least 0).

## Trust model

Scripts are not given the file system. `vimp.tunables` is the only way a script touches `tunables.json`, and the server
checks every call (the `tunable` op is typed with typia like the other calls of the scripting module). Any resource
can read and write any key, the same as `vimp.emit` is open to every resource: install only scripts you trust. The
`<resource>.<key>` prefix is a convention to avoid clashes, not a permission.

## Tests

`packages/apps/server/src/modules/scripting/tests/tunables.test.ts` covers loading (nested, flat, no file), hot
reload and the changed keys, a file created later, a broken file keeping the old values and recovering, limits, `set`
(atomic write, nested creation, flat keys, one event), refusal over a broken file, the console commands and fallbacks.
`tunablesAdmin.test.ts` covers the staff command, and the example resource tests (`economy`, `raceArena`, `events`,
`world`, `freeroam`, `derby`, `ctf`, `hideseek`, `timetrial`) check that each reads tunables with its fallback.
