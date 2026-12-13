# Script UI elements

Server scripts draw interfaces with `ui` messages (`docs/protocol.md`). Coordinates and sizes are fractions of the
screen (`0` is left or top, `1` is right or bottom). Text `size` is a fraction of the screen height; `0.016` is the
size of the chat. Colours are `RRGGBBAA` hex (eight digits, alpha last). An `id` matches `[A-Za-z0-9_.:-]{1,64}`.

An element with any invalid field is ignored as a whole. At most 64 elements exist at once.

| `k` | Fields (`?` optional, default) | Notes |
| --- | --- | --- |
| `text` | `x`, `y` in 0..1; `text` up to 240 chars; `size?` 0.005..0.1 (0.016); `color?` (`FFFFFFFF`); `align?` `l` `c` `r` (`l`) | `x` is the left, centre or right edge according to `align`; `y` is the top. |
| `rect` | `x`, `y`, `w`, `h` in 0..1; `color` | A filled rectangle. |
| `bar` | `x`, `y`, `w`, `h` in 0..1; `v` 0..1; `color?` (`3B82F6FF`); `back?` (`00000099`) | A background rectangle with a filled part `w * v` wide. |
| `menu` | `title` up to 240 chars; `items` 1..20 strings of up to 80 chars; `sel?` 0..19 (0) | Centred list. A `sel` past the last item selects the last one. |
| `toast` | `text`; `ms?` 500..30000 (4000); `color?` (`FFFFFFFF`) | Top right, expires by itself. `color` tints the text and the edge. |

Elements draw in the order they were first set (replacing keeps the place), so set backgrounds before their text.
Toasts always draw last.

## Menus

While a menu is open the player's Up, Down, Enter and Esc go to it. Up and Down wrap around. Enter closes the menu and
sends `uie { id, item }` (0-based); Esc closes it and sends `uie { id, closed: true }`. The menu is gone locally either
way, so `set` it again if the script wants to keep it open. If the chat is open the menu gets no keys. The newest menu
has the keys when several are open.

## Local test

`/ui-test` in the chat shows a demo menu, a bar and a toast. Its ids start with `~`, which a server can never use, and
its events are not sent to the server.

## Not available yet

Images (`drawImage`) are not part of the element set.
