# Events resource

`examples/resources/events` runs timed server events, announces them with toasts and pays rewards by raising
`economy:add(name, amount, xp)` for the [economy resource](resources-economy.md). It has no money of its own: without
`economy` running the payouts are simply ignored.

Each kind of event has its own timer. The delay to the next one is drawn between the two numbers of `intervalMs`
(`[min, max]`), counted from the end of the last one. Every `config.json` range accepts a single number as well.

## Loot drop

1. After the delay, a marker object (`vimp.createObject(model, position, 0, { fixed: true })`) appears and every player
   gets a toast and a chat line with a location hint.
2. The position is a random entry of `spots` (`{ "name", "p": [x, y, z], "hint" }`). With no spots it is placed
   `scatter` metres (a range) from a random living player, and the hint says how far and from whom. The server has no map
   data, so the shipped config has an empty `spots` list: add coordinates of your own world to get fixed places.
3. The loot is checked on every `tick` (`tickRate` 5 in `resource.json`, so a player has to be within `radius` metres
   for about 0.2 s of a tick, not just pass by faster). Dead players and players without a position are skipped; if
   several are inside, the nearest one gets it. The winner gets `economy:add(name, money, xp)` with `money` and `xp`
   drawn from their ranges, the object is removed and the others get a toast.
4. Not taken within `lifetimeMs` (1 s to 1 h): the object is removed and a toast says so. Only one drop exists at a time and
   it needs `minPlayers` living players.

## Hunt

1. With at least `minPlayers` (2 or more) online, a random living player is chosen. Everyone gets a toast with the target
   and the reward, the target gets a toast of their own and the chat gets a line.
2. Every `pingMs` (at least 250) a toast gives the target's position rounded to 100 m.
3. A death of the target caused by another player pays that killer `economy:add(killer, killMoney, killXp)`. A death
   without a killer, a suicide or the target leaving ends the hunt without payout.
4. If the target stays alive for `durationMs`, they get `surviveMoney` and `surviveXp`.

## Starting an event by hand

Another resource can raise `events:start` with `'loot'` or `'hunt'`. It does nothing while that kind is running or
when there are not enough players. The event is not permission checked, so only scripts can emit it (a player cannot).

## Configuration

See `examples/resources/events/config.json`. `loot` keys: `enabled`, `minPlayers`, `intervalMs`, `lifetimeMs`,
`radius`, `model` (hex hash, the default is the original game's `prop_money_bag_01` and is **not verified** for this
game), `money`, `xp`, `scatter`, `spots`. `hunt` keys: `enabled`, `minPlayers`, `intervalMs`, `durationMs`, `pingMs`,
`killMoney`, `killXp`, `surviveMoney`, `surviveXp`.

## World boss: not possible with the current API

A world boss (a ped that players fight and that pays on defeat) was left out on purpose. A script can create a ped
(`vimp.createPed`) but cannot observe damage on it: `playerHit` is only raised between players, there is no hit or
death event for entities, and an entity exposes no health. Nor can a script give it behaviour. Until the server
reports damage to entities (for example an `entityHit` event with attacker and damage, and an entity `health`), the
boss would have to be faked, so it is not part of this resource.

## Tests

`packages/apps/server/src/modules/scripting/tests/events.test.ts`: pickup by the nearest player, once only; far and
dead players; expiry; scatter; minimum players; hunt payout, survival, suicide and leave.
