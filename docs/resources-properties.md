# Properties resource

`examples/resources/properties` sells garages and apartments. It owns no money: every purchase, rent payment and refund
goes through the [economy resource](resources-economy.md), so start `economy` too. The [garage resource](resources-garage.md)
reads how many parking slots a player's properties give.

## What a property is

Properties come from `config.json` (see below). **Interiors are not available**, so "entering" teleports the player to
the property's exit point and "leaving" teleports back to the entrance. The instance rule is a rule of the script, not of
the world:

- Only the owner and the players the owner invited can enter. A locked property is owner only.
- Access is checked again on every `tick`: a player inside who is kicked, or when the owner locks the property, is sent
  back to the entrance.
- It is **not** a separate world. Other players are not blocked physically: anybody can walk or teleport to the exit
  coordinates, and they will see and hear the people there. Put the exit points somewhere nobody goes by chance.
- The positions in the shipped `config.json` are placeholders and have not been checked against the map of this game.

## Commands

`/property` (alias `/props`) with no argument opens the menu (`prop.main`, `prop.list`, `prop.mine`, `prop.manage`, see
[scripting-ui.md](scripting-ui.md)): properties for sale (pick one to buy), my properties (enter or leave, teleport to
the entrance, lock, sell), and "enter or leave here".

| Command | Does |
| --- | --- |
| `/property list`, `mine` | catalogue with ids and prices, or your own properties |
| `/property buy <id>` | buys a property that is for sale |
| `/property sell [id]` | sells it back for `price * sellRatio` |
| `/property enter`, `leave` | uses the entrance you stand at (`entranceRadius`), or leaves the property you are in |
| `/property goto [id]` | teleports to the entrance of your property |
| `/property lock [id]`, `unlock [id]` | toggles the lock |
| `/property invite <player> [id]`, `kick <player> [id]`, `guests [id]` | manages up to 10 guests; the invited player must be online |

Without `id` a command uses the property you are in or at, or your only one.

A HUD hint (`prop.hint`, bottom centre) appears within `hintRadius` of an entrance: "for sale", the command to enter, or
"private". It is drawn from the `tick` event.

## Money

Each purchase uses a request id `prop:<boot>:<n>` (`<boot>` is random per start). `economy:spend(requestId, name, price)`
is answered by `economy:spent` or `economy:denied`; answers with an unknown id are ignored.

- One open purchase per player; a property is reserved for the open request, so two players cannot both pay for it.
- If the bank does not answer within `timeoutMs` the player is told and may try again; the old request stays known for
  60 s, so a late `spent` still grants the property. Nobody is charged for nothing.
- Selling removes the ownership first and then emits `economy:add(name, price * sellRatio, 0)`.
- Rent (optional, `rent` on a property): an online owner pays once per `rentPeriodMs`. The due time moves forward when the
  request is sent. A denied payment counts as missed; after `rentMaxMissed` misses the property is repossessed, without
  refund. Offline owners pay nothing.

## Storage and events

`vimp.storage` key `p:<player name>` holds `{ props: { <id>: { locked, guests, due, missed } } }`, saved at every change
(`data/properties.json`). Ownership is loaded at start, so it survives a restart.

| Event | Direction | Arguments |
| --- | --- | --- |
| `property:query` | in | `name`: asks for the state of a player |
| `property:state` | out | `name, [{ id, name, kind, slots }]`: after every change, when a player joins, and on request |

## Configuration (`config.json`)

| Key | Default | Meaning |
| --- | --- | --- |
| `currency` | `$` | prefix of amounts |
| `sellRatio` | 0.5 | share of the price paid back on sale (0..1) |
| `maxPerPlayer` | 4 | properties per player |
| `entranceRadius`, `hintRadius`, `interiorRadius` | 3, 12, 80 | metres: use an entrance, show the hint, how far from the exit counts as still inside |
| `timeoutMs` | 3000 | wait for the bank |
| `rentPeriodMs`, `rentMaxMissed`, `rentCheckMs` | 3600000, 3, 10000 | rent period, misses before repossession, how often due dates are checked |
| `properties` | | up to 19 entries |

A property: `{ "id", "name", "kind": "garage" | "apartment", "price", "slots", "rent"?, "entrance": [x, y, z, heading?], "exit": [x, y, z, heading?] }`.
`id` matches `[A-Za-z0-9_-]{1,32}`; `slots` (vehicle slots) defaults to 4 for a garage and 1 for an apartment. Bad
entries are logged and skipped. Prices live here, not in the script.

## Tests

`packages/apps/server/src/modules/scripting/tests/properties.test.ts`: buy and charge once, denied purchase, two buyers,
sell and refund, persistence of ownership, guests and lock across a restart, the instance rule with invite and kick, hint
and teleport, rent and repossession, a slow bank.
