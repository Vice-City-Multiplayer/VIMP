# Appearance

Players sync the ped model and, where the host exposes the natives, clothing and props.

## Wire

Defined in `packages/shared/contracts/src/wire/look.ts`, mirrored by `packages/apps/mod/src/look.rs` and `proto.rs`.

```json
{ "m": "<ped model hash, hex>", "c": [drawable, texture, ...], "p": [index, texture, ...] }
```

- `c`: component pairs, slot = position / 2, at most 12 pairs (24 numbers). A drawable of `-1` means "leave this slot".
- `p`: prop pairs (hat, glasses, ...), at most 8 pairs. An index of `-1` removes the prop.
- Every number is an integer from -1 to 1000 and both arrays have an even length; anything else is dropped.
- No head blend or face data: the native table has no such natives.

| `t` | Direction | Fields |
|---|---|---|
| `look` | client to server | `look`: the player's current look |
| `lookreq` | client to server | `id`: send me the look of that player |
| `look` | server to client | `id`, `lv`, `look` |
| `act` `{ a: 'look', look }` | server to client | force the receiving player's look |

`st.lv` (a counter, only in `snap` entries) is the version of that player's stored look; it is left out while no look
is known.

### Design: pull, not push

The server keeps the latest look per player and bumps `lv` whenever it changes. Every snap entry carries `lv`. A client
that sees an `lv` it does not hold for a ghost sends `lookreq {id}` (at most once every 1.5 s per player) and the
server answers with `look {id, lv, look}`. Because the snap keeps repeating the `lv`, a lost request or reply is
retried by itself, and the server needs no per-recipient bookkeeping: only players present in a client's snaps are
ever requested, so it follows the interest model. The client keeps at most 512 versions in memory.

Server rules: a look is accepted at most every 200 ms per player, must pass the typia contract plus the even-length
rule, and an unchanged look does not bump `lv`. The model hex is lower-cased.

## Server scripts

`player.setLook({ m, c, p })`, `player.setModel(hash)` (clears components and props) and `player.getLook()` /
`player.look`, see `docs/scripting.md`. `RelayHost.setLook(id, look)` stores the look (so `lv` bumps for everyone) and
sends `act { a: 'look' }` to that player, whose mod applies it and reports it back like any change.

## Client behaviour: appearance

- Every 0.5 s the mod reads the local look (model through `GET_ENTITY_MODEL`, components and props through the natives
  listed in `dress.json`). A look that is the same on two consecutive reads and differs from the last one sent is
  sent as `look`; the last one is repeated every 10 s and on every join, the server ignores repeats.
- A received look is stored per ghost and applied when the ghost ped exists and its model matches. Applying happens at
  most for one ghost per tick; every 2 s the ghost is read back and re-dressed if the game changed it.
- The ghost model itself follows `st.m`, as before: a model change respawns the ghost.
- `act look` and `/look` set the local wanted look: a different model is requested, loaded (6 s limit) and set with
  `SET_PLAYER_MODEL`, then components and props are applied.
- Without `dress.json` hashes the component and prop natives are not called at all: only the model is synced, and the
  look sent to the server carries the wanted components so server scripts still see what was chosen.

### `/look`

`/look` opens a menu of presets, `/look next`, `/look prev`, `/look <name or number>` pick directly and `/look reset`
forgets the saved choice. Presets come from `looks.json` in the mod's data folder (`<VODKA>\mods\VIMP`), falling back to
the copy built into the plugin (`packages/apps/mod/looks.json`):

```json
[ { "name": "Beach", "m": "<optional ped model, hex>", "c": [-1, -1, 3, 1], "p": [0, 1] } ]
```

At most 19 presets, names up to 40 characters. The chosen look is saved to `look.json` in the same folder and
re-sent on every join. Server-forced looks are not saved.

### `dress.json`

The game's clothing natives are not in the native table, so their hashes are configured instead of compiled in:

```json
{ "get_drawable": "0x..", "get_texture": "0x..", "set_component": "0x..",
  "get_prop": "0x..", "get_prop_texture": "0x..", "set_prop": "0x..", "clear_prop": "0x.." }
```

Calling conventions assumed (entity, then ints): `get_*(ped, slot)`, `set_component(ped, slot, drawable, texture,
palette 0)`, `set_prop(ped, slot, index, texture, attach true)`, `clear_prop(ped, slot)`. Components need the first
three, props need all four prop entries. Not decided here: `server.json` `looks` presets (not sent in `welcome`).
