# World resource

`examples/resources/world` keeps the server clock and the weather and adds `/time` and `/weather` for staff.

## Clock

The server core only has `vimp.setTime('HH:MM', speed)` (`speed` is game seconds per real second, 0 holds the time,
the game's own pace is 30). A script cannot read the clock back and cannot change only the speed: `setTime` always
carries a time. The resource therefore keeps a **mirror** of the clock (the time of the last `setTime` plus the real time
since then, times the speed) and sets the clock again whenever the speed has to change:

- `daySpeed` between `nightEnd` and `nightStart`, `nightSpeed` otherwise (defaults 20 and 60, night from 21:00 to
  05:00). The check runs once a second, and the clock is set again when the phase changes.
- The wire has no seconds, so each re-set cuts the time to the minute: the clock loses up to 59 game seconds per
  change, which is a few real seconds at most. Players joining later get the clock from the server as usual.
- `start` is the time of the first run. With `resume` (default) the mirror is saved (`vimp.storage`, key `clock`) every
  30 s, on every staff change and when the resource stops, and the next start continues from it.

## Weather

`mode` in `config.json`:

| `mode` | Behaviour |
| --- | --- |
| `random` | `initial` is applied (or a draw when empty), then every `minMs` to `maxMs` real milliseconds a new weather is drawn from `types` |
| `schedule` | the entry of `schedule` in force at the game clock is applied (`{ "at": "08:00", "weather": "RAIN" }`); `weather` may also be a weights object that is drawn from each time the entry starts. Before the first entry of the day the last entry of the previous day applies |
| `off` | the resource never touches the weather |

A draw is `types: { NAME: weight }`, weights are relative. Names that are not letters, digits or `_` (1 to 32
characters) and weights that are not above 0 are ignored, and a draw never repeats the current weather unless it is
the only choice.

### Valid weather names

The server only validates the **shape** of a name (`WeatherName` in `packages/shared/contracts/src/wire/messages.ts`:
`^[A-Za-z0-9_]{1,32}$`). The mod hashes the name with joaat and passes it to the game's weather native, so a name the
game does not know is accepted by the server and probably does nothing. The list in the resource (`EXTRASUNNY`,
`CLEAR`, `CLOUDS`, `SMOG`, `FOGGY`, `OVERCAST`, `RAIN`, `THUNDER`, `CLEARING`, `NEUTRAL`, `SNOW`, `BLIZZARD`,
`SNOWLIGHT`, `XMAS`, `HALLOWEEN`) is the original game's and has **not been verified** against this game. `/weather`
accepts the names of that list plus those in `types`, `schedule` and `allowed`.

## Commands

Everybody can read; changing needs a staff role.

| Command | Does |
| --- | --- |
| `/time` | shows the time, the phase and the speed |
| `/time HH:MM` or `dawn`, `morning`, `noon`, `dusk`, `evening`, `night`, `midnight` | sets the time |
| `/time freeze`, `/time resume` | holds or releases the clock |
| `/time speed <day> [night]` | sets the speeds (0 to 3600) until the config is reloaded |
| `/weather` | shows the weather |
| `/weather list` | lists the names accepted |
| `/weather <NAME>` | sets it and stops automatic changes |
| `/weather auto` | goes back to the random draw or schedule |

`roles` in `config.json` lists which roles may use each command (`time` and `weather`, default `["admin", "mod"]`).

## Staff handshake with the admin resource

The resource has no list of staff. It asks the `admin` resource through two custom events:

1. The player runs a command that changes something. The resource emits `admin:isStaff(requestId, name)` with an id
   like `world:<boot>:<n>` and starts a timer of `handshakeMs` (500 ms at most).
2. The admin resource answers with `vimp.emit('admin:staff', requestId, name, role)`, where `role` is `'admin'`,
   `'mod'` or `null`.
3. A role in the list of the command runs it. Any other role, or `null`, prints "You are not allowed to do that.".
   **No answer within the time means no**: the player is told the permissions could not be checked and nothing
   changes. An answer for another id or name, or one that comes late, is ignored.

An admin resource only has to do this:

```js
vimp.on('admin:isStaff', (requestId, name) => {
    vimp.emit('admin:staff', requestId, name, roleOf(name)); // 'admin', 'mod' or null
});
```

Input is checked before the handshake, so a bad `/time` or an unknown weather never reaches the admin resource.

## Tests

`packages/apps/server/src/modules/scripting/tests/world.test.ts` runs the resource with a stand-in admin resource:
start time and speed, the switch to night, permissions (admin, mod, no role, no answer), bad input, freeze and speed,
a held weather, weighted draws with a seeded `Math.random`, the schedule and resuming the saved clock.
