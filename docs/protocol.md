# Protocol (v1)

JSON in UDP datagrams, default port 7788. Every message has a `t` (type). The source of truth is
`packages/shared/contracts/src/wire/messages.ts`; `packages/apps/mod/src/proto.rs` mirrors it.

## Client → server

| `t` | Fields | When |
|---|---|---|
| `hello` | `v` (protocol version), `name`, `pw?` | every second until `welcome` |
| `st` | `s` (sequence), `st` (state) | 15 Hz |
| `ping` | `c` (client clock, ms) | every 2 s |
| `bye` | | on disconnect |
| `info` | `n?` (nonce) | launchers and master lists |
| `chat` | `text` (1–120 characters, no control characters) | the player presses Enter in the chat |

A state:

```json
{ "p": [x, y, z], "h": 90.0, "m": "<ped model, hex>",
  "veh": { "m": "<vehicle model, hex>", "p": [x, y, z], "r": [pitch, roll, yaw] } }
```

`veh` is left out on foot.

## Server → client

| `t` | Fields |
|---|---|
| `welcome` | `id`, `server` (name), `motd` |
| `deny` | `reason`, an English sentence shown to the player |
| `snap` | `pl`: `{ id, n, ...state }` of the other players, at most six per datagram |
| `join` / `left` | `id`, `name` |
| `pong` | `c`, as the client sent it |
| `info` | `n`, `name`, `desc`, `players`, `max`, `ver`, `proto`, `pw`, `names` |
| `chat` | `id`, `name`, `text`: sent to every player, the sender too |

## Rules

- A player silent for 10 s is dropped. Each player may send 60 messages a second.
- States with coordinates outside ±100000, non-hex models or unknown shapes are dropped.
- Repeated names get a suffix: `Ana`, `ana#2`.
- A player may chat once every 750 ms; faster lines are dropped. Names and chat with control characters are dropped.

## Master list (HTTP, Readable)

- `POST /listings` `{ "port": 7788, "host"?: "play.example.com" }`: the address is `host`, or the connection's
  address when `host` is missing; the master asks the server for `info`
  over UDP before listing it. `502 Listing::Unreachable` when it does not answer, `429 Listing::TooManyFromAddress`
  past eight servers per address.
- `GET /listings` → `{ "data": [{ "address", "name", "desc", "players", "max", "version", "locked", "seenAt" }] }`,
  only servers seen in the last 90 s.
