# Resource: freeroam (free roam with jobs)

`examples/resources/freeroam` has no rounds: players roam freely and pick a job. It works with one player (taxi and
delivery) and with several (mechanic).

## Commands

| Command | Does |
|---|---|
| `/job` | opens a menu (`player.ui.menu('job', ...)`): Taxi, Delivery, Mechanic (on duty), Quit job, Stats |
| `/job taxi\|delivery\|mechanic\|quit\|stats` | the same without the menu |
| `/repair` | ask the mechanics on duty to repair your vehicle (you must be in a vehicle) |
| `/fix [player]` | mechanic only: repair a player who asked |

## Jobs

- **Taxi** (needs a vehicle): a passenger point is picked from `taxi.pickups`. A HUD line shows the distance and the
  compass direction (`Pick up passenger: 230 m NE`); drive within `pickupRadius`, then a drop-off at least
  `minTripMeters` away is chosen from `taxi.dropoffs`. Pay at the drop: `min(maxPay, base + perMeter * tripMeters)`.
  If `taxi.passengerModel` is set the server also creates a ped at the pickup (`vimp.createPed`); the mod does not
  spawn entities of that kind yet (see `docs/netcode.md`), so the HUD line is the marker that works today.
- **Delivery**: same flow on foot or by vehicle with `delivery.pickups` / `delivery.dropoffs`.
- **Mechanic**: toggle duty with `/job mechanic`. A player runs `/repair`; every mechanic on duty gets a toast. The
  mechanic goes within `maxDistance` metres and runs `/fix <name>`; the target's vehicle receives
  `vehicleSet({ fix: true })` and the mechanic is paid `fee`.

Pay goes out with `vimp.emit('economy:add', name, amount, xp)`; with no economy resource nothing happens. Per player
counters (`taxi`, `delivery`, `mechanic`, `earned`) are kept in `vimp.storage` key `stats`.

## Anti-abuse

- a cooldown after every completed job (`cooldownMs`) and for mechanics after every repair;
- a job times out after `timeoutMs`;
- trips faster than `maxSpeed` m/s (teleport or exploit) are not paid;
- `maxPay` caps a payment; stops must be at least `minTripMeters` apart when the point list allows it;
- repairs need a pending `/repair` request (expires after `requestTtlMs`, one request per `requestCooldownMs`), a
  distance check, a per mechanic/target `pairCooldownMs`, no self repair, and an undamaged vehicle (bodyHealth and
  engineHealth at least 950, no burst tyres, broken doors or windows) is repaired without pay. When the client did not
  report vehicle health the vehicle counts as damaged;
- state is dropped when a player leaves.

## config.json

Top level `maxSpeed`, then `taxi`, `delivery` (`pickups`, `dropoffs`, `pickupRadius`, `dropRadius`, `minTripMeters`,
`base`, `perMeter`, `maxPay`, `xp`, `cooldownMs`, `timeoutMs`, taxi: `passengerModel`) and `mechanic` (`fee`, `xp`,
`maxDistance`, `requestTtlMs`, `requestCooldownMs`, `pairCooldownMs`, `cooldownMs`). Points are placeholders around
the server spawn: **the owner must adjust them in game** (use `/pos` at each spot, edit the file, `restart freeroam`).

## Tests

`tests/freeroam.test.ts`: menu, vehicle requirement, taxi payment by distance and cooldown, speed limit, mechanic
request/distance/fix/pay/duplicate, undamaged vehicle, leaving mid job.
