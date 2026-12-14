# Garage resource

`examples/resources/garage` keeps personal vehicles per player name: `/garage` lists, takes out, parks, renames the
plate, repairs and recovers them. Payments go through the [economy resource](resources-economy.md); vehicles come from the
[shop](resources-shop.md) or from staff, and the number of parking slots from the
[properties resource](resources-properties.md). Start `economy`, `shop`, `properties` and `garage` together.

## Storage

`vimp.storage` key `g:<player name>` (`data/garage.json`) holds `{ next, vehicles: [...] }`. A vehicle has `id`, `model`
(hex), `label`, `colour`, `rgb`, `plate`, `livery`, `bodyHealth`, `engineHealth`, `brokenDoors`, `brokenWindows`,
`burstTyres`, `slot` (a property id, or `null` for the street) and `wrecked`. It is saved when it changes, when the owner
leaves, every `saveIntervalMs` and when the resource stops.

## Getting a vehicle

- Shop: set `"vehicleDelivery": "garage"` in the shop's `config.json`. The shop then no longer spawns the vehicle but emits
  `shop:vehicle(name, model, colour, plate, price, label, rgb)` after the payment (`name` is the player's name, `colour` and
  `plate` come from the entry's `set`, or `null`). With the default `"spawn"` the shop behaves as before and emits nothing, so
  one purchase never produces two vehicles.
- Staff: `/givecar <player> <model hex> [plate]` for names in `staff` of the garage config, or in `roles.admin` of the
  admin resource config.
- If the vehicle does not fit (see below), the garage refuses it and, when the event carried a `price`, refunds it with
  `economy:add`.

## Slots

Capacity is `streetSlots` plus the `slots` of the properties the player owns (learned from `property:state`; the garage asks
with `property:query`). Every vehicle sits in one slot. A car parked in a property can only be taken out within `parkRadius`
of that property's entrance or exit; a street car can be taken out anywhere. When parking, the car goes to your property
slot if you stand at one with room, otherwise it keeps its slot. When a property is sold its cars move to free slots or to
the street, even if that leaves the street over its limit (nothing is deleted, but no new vehicle fits until there is room).

## Commands

| Command | Does |
| --- | --- |
| `/garage` | menu of your vehicles (`garage.main`, `garage.vehicle`): take out, park, repair, recover |
| `/garage list` | numbered list with state |
| `/garage spawn [n]` | creates the vehicle in front of you with `vimp.createVehicle`; one at a time |
| `/garage park` | stores the current state and destroys the entity |
| `/garage plate <text>` | `plateFee`; 1 to 8 letters, digits or spaces, unique among your vehicles; you must sit in the vehicle |
| `/garage repair` | `repairFee`; you must sit in a damaged vehicle; `vehicleSet({ fix, bodyHealth: 1000, engineHealth: 1000 })` |
| `/garage recover [n]` | `recoverFee` for a wrecked vehicle: cleared damage, parked again |

A vehicle is **wrecked** when the vehicle the owner sits in reports body or engine health at or below `wreckBelow`
(permille). It is destroyed, marked wrecked and cannot be taken out until recovered. A vehicle that nobody sits in within
`claimMs` goes back to its slot. Payments use fresh request ids like the shop does: one open payment per player, a late
`spent` still delivers, and when the action is no longer possible by then (the vehicle is gone) the money is refunded.

## How the look is applied

`vehicleSet` only changes the vehicle the player sits in, and server-created entities have no setter, so the stored look
is applied once, when the owner is in the vehicle (checked in `tick`, model match and within 30 m). Then, after
`settleMs`, the state read from `player.vehicle` is stored (only fields the mod reported). The first seconds are not stored,
so the car's default look never overwrites the saved one.

Who sees what (see [vehicles.md](vehicles.md)): health, doors, windows, tyres, lights and the repair reach other players.
**Colour, plate, livery and extras are stored and sent but the natives to show them on other players' clients are missing**:
they are applied to the owner's own car where the mod can, and other players may see the stock colour and plate. The
mod does not read RGB, plate or livery back from the game, so a colour or plate changed outside a script is not seen; only
what a script set (and the palette colour) is stored. Livery is never read, so it is kept as stored.

## Configuration (`config.json`)

`currency`, `streetSlots` (1), `maxVehicles` (18), `saveIntervalMs`, `plateFee`, `repairFee`, `recoverFee`, `parkRadius`
(40 m), `wreckBelow` (10), `settleMs` (3000), `claimMs` (120000), `timeoutMs`, `spawnAhead` (4 m), `staff`, and `models`
(hex model to label). Prices are here, not in the script. The property positions are read from the config of the
properties resource.

## Tests

`packages/apps/server/src/modules/scripting/tests/garage.test.ts`: a shop purchase stored once, spawn and apply, park and
spawn again with the saved look after a restart, despawn on leave, wreck and recovery fee, paid plate and repair and a
denied payment, slot limits and the refund, property slots and selling, staff only.
