# Shop resource

`examples/resources/shop` adds `/shop`, a menu with two sections: ped models (outfits) and vehicles. It owns no money:
every purchase goes through the [economy resource](resources-economy.md), so start `economy` too.

## Flow

1. `/shop` opens the menu `shop.main`; the choices open `shop.models` and `shop.vehicles` (ids of `playerUiEvent`, see
   [scripting-ui.md](scripting-ui.md)). Each line shows the price; the last line is `Back`.
2. Choosing an item creates a request id `shop:<boot>:<n>` (`<boot>` is random per start, so ids never repeat after a
   restart) and emits `economy:spend(requestId, name, price)`.
3. `economy:spent(requestId, name)` delivers the item once; `economy:denied(requestId, name)` tells the player they
   cannot afford it. Answers whose id is unknown (a repeat, another resource's request) are ignored.

No double charge:

- A player has one open purchase at a time; a second click meanwhile only prints "still being processed".
- Each purchase has its own id and is delivered at the first answer only. The economy answers a repeated id with the
  same result and never charges it twice.
- If no answer arrives within `timeoutMs` the player is told the bank is not answering and may try again (new id). The
  old request stays known for 60 s: a late `spent` still delivers the item (the player was charged), so it is never
  charged for nothing.
- If the buyer has left when `spent` arrives, the shop refunds the price with `economy:add(name, price, 0)`.
- Dead players cannot buy.

## What is delivered

| Section | Action | Limits |
| --- | --- | --- |
| Models | `player.setModel(m)`, or `player.setLook({ m, c, p })` when the entry has `c` or `p` | Only the model syncs. The clothing natives are not in the native table, so components and props only reach the server and the wire unless the client has a `dress.json` (see [appearance.md](appearance.md)) |
| Vehicles | `player.spawnVehicle(m)`, then `player.vehicleSet(set)` | `vehicleSet` changes the vehicle the player sits in, so the shop retries every `vehicleSetDelayMs` (up to `vehicleSetTries` times) until `player.vehicle` is not `null`. Per [vehicles.md](vehicles.md), colours, plate, livery and extras are read and carried on the wire but have no native to apply them to ghost vehicles, so other players may not see them. Health, doors, lights, tyres and `fix` are applied |

## Configuration

`config.json`:

```json
{
    "currency": "$",
    "timeoutMs": 3000,
    "vehicleSetDelayMs": 1500,
    "vehicleSetTries": 6,
    "vehicleDelivery": "spawn",
    "models": [ { "name": "Beach outfit", "price": 400, "m": "d1feb884", "c": [-1, -1, 3, 1], "p": [0, 1] } ],
    "vehicles": [ { "name": "Faggio scooter", "price": 800, "m": "9229e4eb", "set": { "colour": 12, "plate": "SHOP", "fix": true } } ]
}
```

- `m` is the model hash in hex (joaat of the lower-case model name). The shipped hashes are the original game's
  names (`a_m_y_beach_01`, `faggio`, ...) and have not been checked against this game: replace them with models that
  exist in your build. Entries with a bad name, price or hash are logged and skipped; at most 19 per section.
- `c` and `p` follow the rules of [appearance.md](appearance.md) (pairs, `-1` leaves a slot).
- `set` takes the options of `player.vehicleSet`.
- `vehicleDelivery` is `spawn` (default) or `garage`: with `garage` a bought vehicle is not spawned but announced with `shop:vehicle(player, model, colour, plate, price, label, rgb)` for the [garage resource](resources-garage.md).

## Tests

`packages/apps/server/src/modules/scripting/tests/shop.test.ts`: menus, a double click, preset looks, a denied
purchase, vehicle spawn plus `vehicleSet`, a refund after the buyer left, and a late answer after the timeout.
