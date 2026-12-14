# Protocol v2 (binary)

A compact binary encoding of the hot messages of [protocol v1](protocol.md), on the same UDP port. Every v2 frame
decodes to exactly the `ClientMessage` / `ServerMessage` objects v1 uses, so nothing above the socket changes. v1
stays fully supported: a server speaks v1 JSON to old clients and v2 to new ones on the same socket.

Implementations: `packages/shared/udp/src/binary` (TypeScript) and `packages/apps/mod/src/binary` (Rust). Both are
checked against the golden vectors in `packages/shared/udp/test-vectors/v2.json`; change a vector and both test suites
tell you the other side drifted.

## Negotiation

1. The client sends the usual JSON `hello` with `"v2": true` (optional field; old servers ignore it).
2. A server that speaks binary answers the JSON `welcome` with `"bin": 2`. Old servers leave it out, and the client then
   stays on JSON for the whole session.
3. From then on both sides send the hot messages below as binary frames. Everything else (`hello`, `welcome`, `deny`,
   `join`, `left`, `world`, `sys`, `dmg`, `kill`, `act`, `ui`, `uie`, `hit`, `dead`, `bye`, `info`) stays JSON.
4. A datagram whose first byte is `{` (0x7b) is JSON, a datagram whose first byte is `0xB2` is binary. The server decides
   per datagram, so a v1 client and a v2 client share one server. Binary frames from a client that did not negotiate
   are dropped. A server may always answer in JSON; a v2 client must keep accepting JSON.

A retried `hello` (lost `welcome`) is answered with the same `welcome`; the session keeps its tables.

## Frame header

```
0      magic   0xB2 (version 2; never '{')
1      type
2      flags   bit0 EXT: a JSON extras blob ends the frame; bit1 DELTA (st only); other bits must be 0
3..    body
```

Maximum datagram: 1200 bytes. A frame that would be bigger is not sent as binary. A decoder that sees an unknown type,
unknown flag, truncated body, trailing bytes, a count larger than the bytes left or an overflowing varint drops the
frame and never throws or panics.

| type | name | direction |
|---|---|---|
| 0x01 | `st` | client to server |
| 0x02 | `ping` | client to server |
| 0x03 | `pong` | server to client |
| 0x04 | `chat` | client to server |
| 0x05 | `chat` | server to client |
| 0x10 | `snap` | server to client |
| 0x11 | `names` | server to client |
| 0x12 | `ack` | server to client |
| 0x13 | `roster` | server to client |

## Primitives

- `varint`: LEB128, little endian, 7 bits per byte. Message counters and sizes stay below 2^53 (8 bytes); 64-bit model
  hashes use up to 10 bytes. Overflow, a missing end or a value beyond the type is a decode error.
- `zigzag`: signed values as `n >= 0 ? 2n : -2n - 1`, then a varint.
- `i24`: signed 24-bit little endian. `u16`: unsigned 16-bit little endian.
- `text`: varint byte length, then UTF-8 (invalid UTF-8 is an error; limits: 128 bytes for names, 512 for chat).
- Rounding is `floor(x + 0.5)` on both sides, so the bytes are identical.

## Quantization

| field | encoding | resolution / range |
|---|---|---|
| position (`p`, `aim`, `veh.p`) | `round(v * 64)` as i24 (absolute) or zigzag delta | 1/64 m, +-131071 m |
| heading and angles (`h`, `veh.r`) | `round((v mod 360) / 360 * 65536)` as u16 (or wrapped zigzag delta) | 0.0055 degrees; the value comes back in [0, 360) |
| speed `sp` | u8 `round(v * 8)` | 1/8 m/s, 0 to 31.875 |
| `hp`, `ar` | varint `round(v * 4)` | 0.25, 0 to 1000 |
| model, weapon (`m`, `w`, `veh.m`) | varint of the hex number | canonical lowercase hex without leading zeros, at most 16 digits |
| action `a` | u8 index of idle, walk, run, sprint, jump, fall, swim, climb | |
| seat `veh.s` | varint `s + 1` | -1 to 15 |
| `dead`, `fire` | a mask bit, no payload | only for `true` |
| roster coordinates | zigzag varint of tenths of a meter | the server already rounds to 0.1 |

Anything that does not fit its encoding (a speed of 40, a model written in upper case, `dead: false`, an unknown
action) is not an error: the codec moves that field into the extras blob and the receiver merges it back.

## Extras blob

When flag EXT is set (or mask bit 12 in a state), the end of the frame (or of the state) holds one `text` whose content is
a JSON object with sorted keys, compact. The receiver copies its keys over the decoded object. It carries:

- fields the codec does not know (new optional fields added to `PlayerState`, `VehicleState` or to a message),
- known fields whose value does not fit the compact encoding.

So adding an optional field to a message needs no codec change: it travels in the extras blob (larger, but correct)
until someone gives it a compact encoding. `__proto__` keys are ignored.

## PlayerState

```
mask     varint   presence bits: 0 p, 1 h, 2 m, 3 veh, 4 a, 5 sp, 6 hp, 7 ar, 8 w, 9 dead, 10 aim, 11 fire,
                  12 EXT, 13 INTRO (snap entries only)
same     varint   only in delta states: bits of fields whose value is unchanged from the base
fields   in bit order, for every bit set in mask and not in same
extras   text, only when bit 12 is set
```

In a full state `p` is three i24 and `h` a u16. In a delta state (flag DELTA) `p` is three zigzag deltas against the base
state and `h` a wrapped zigzag delta; every other field is either unchanged (bit in `same`, nothing sent) or sent in full.
Deltas are always computed on the quantized values, so both sides agree to the bit.

Vehicle (`veh`): a varint mask (bit0 `o`, bit1 `s`, bit2 extras, bit3 same model as the base vehicle, bit4 position is a
delta against the base vehicle, bit5 `veh` is `null`, nothing else follows), then `m` (varint, unless bit3), `p` (three
i24, or three zigzag deltas with bit4), `r` (three u16), `o` (varint), `s` (varint), extras.

## st (client to server)

```
header  type 0x01, flags (DELTA when a base is used)
seq     varint  the v1 `s`
back    varint  only with DELTA: seq - base sequence, at least 1
state   PlayerState
extras  only with EXT: unknown top level keys of the message
```

The base of a delta is a state the server has acknowledged. The server puts `ack` (the newest `st` sequence it
decoded) into every `snap` and `ack` frame. The client keeps its last 64 quantized states by sequence, uses the newest
acked one as the base while it is at most 30 sequences old, and otherwise sends a full state. A lost datagram therefore
costs nothing but a larger next frame, and a server that no longer has the base drops the frame (the client falls back
to a full state when acks stop). The server keeps the last 32 states per player.

## snap (server to client)

```
header  type 0x10
ack     varint  newest st sequence the server decoded from this client (0 = none)
count   varint  at most the bytes left
entry*  count times:
          idx   varint  the recipient-specific index of the player
          mask  varint  as above; bit 13 INTRO adds  id varint, name text  before the fields
          fields
extras  only with EXT
```

Indexes are per recipient, assigned from 1 and never reused, so a stale table can never name the wrong player. The first
snap that includes a player carries INTRO (id and name); later snaps carry just the index. Entries are always full states
(no delta); an entry whose index the client does not know yet is skipped. Because an introduction can be lost, the
server also sends a `names` frame with the whole table every 4 s, and drops indexes unused for 10 s. The server fills a
datagram until about 1170 bytes and sends several snap frames when a recipient has more players.

## names, ack

`names` (0x11): `count`, then `idx` varint, `id` varint, `name` text. `ack` (0x12): `ack` varint; the server sends it
when no snap carried the newest ack, at most every 250 ms, so a lone player still gets deltas.

## ping, pong, chat, roster

- `ping` / `pong`: `c` varint (a safe integer; larger values stay JSON).
- `chat` up: `text`. `chat` down: `id` varint, `name` text, `text` text.
- `roster` (0x13): `g`, `ms`, `n`, `o` varints, `count`, then per entry `id` varint, `name` text, `x`, `y`, `z` as zigzag
  tenths. The server builds the v1 roster datagrams once and converts them per binary recipient.

## Measured sizes

From `packages/shared/udp/src/binary/tests/size.test.ts` (typical state: position, heading, ped, action, speed, health,
armour, weapon, aim):

| message | v2 | v1 JSON | ratio |
|---|---|---|---|
| `st` on foot, steady (delta) | 14.3 B | 174 B | 12x |
| `st` on foot, full | 41 B | 159 B | 3.9x |
| `st` in a car, steady | 23 B | 167 B | 7x |
| `snap` of 6 players, steady | 245 B (about 40 B per player) | 1004 B | 4.1x |
| `snap` of 6 players, first one with names | 302 B | | |

A snap of six players uses about a quarter of one 1200 byte datagram. Encoding snaps for 2000 recipients with 40 players
each takes about 0.2 s in the load test (budget 3 s). At 15 Hz a steady player uploads about 215 B/s instead of 2.6 KB/s.

## Compatibility notes

- `PROTOCOL_VERSION` stays 1: v2 is an encoding negotiated on top of it, so v1 clients and servers need no change.
- Headings and angles come back modulo 360 (a heading of -90 arrives as 270); positions are rounded to 1.6 cm.
- The frame budget is 1200 bytes; v1 JSON datagrams keep their own limit.
- A server restart behind the same address drops all sessions, so a client falls back to `hello` and a fresh negotiation.

## Adding a field

1. Add it to `messages.ts` and `proto.rs` as an optional field. It already travels through the extras blob.
2. Optional: give it a compact encoding with a new mask bit (bit 14 and up; raise the mask limit in `state.ts` and
   `state.rs`, add the field to both field tables) and add golden vectors to `tests/vectorCases.ts`, then run
   `WRITE_VECTORS=1 npx vitest run src/binary` in `packages/shared/udp`. Old receivers reject unknown mask bits, so a
   new compact field needs a negotiated `bin` version bump.
