# The game server and the master

## Game server (`packages/apps/server`)

Plain Node with `node:dgram`; no HTTP, so no Readable. Its source is also imported by the launcher, which runs a
`GameServer` in process for "Host a server", so every import inside the package is relative.

```
src/server.ts                         boot: SERVER_SETTINGS (default server.json) or the defaults, stop on signals
src/shared/settings.ts                server.json → RelaySettings, typia-checked, unknown fields refused
src/modules/relay/services/GameServer the socket: hello, state, ping, bye, info; ticks snapshots, sweeps the silent
src/modules/relay/services/Roster     players by "host:port", unique names (Ana, ana#2)
src/modules/relay/services/VoteKick   /vote-kick: one vote at a time, majority of the others, host refused 15 min
src/modules/relay/services/snapshots  the other players' states, six per datagram
src/modules/relay/services/History    LagComp: position history and bounded rewind for hits
src/modules/relay/services/Entities   networked entities: ownership (Ownership), interest and snapshots (EntityCast)
src/modules/relay/services/inbound    packet → ClientMessage, typia's is(); anything else is dropped
src/modules/relay/services/Announcer  POST /listings to every master every 30 s
```

```
src/modules/scripting                 server scripts: one Worker per resource, the vimp API, see docs/scripting.md
contracts/host.ts                     RelayHost: the only thing the runtime knows about the game server
```

- A player silent for 10 s is dropped; each may send 60 messages a second.
- A state with a sequence older than the last one is dropped (sequences wrap at 2^32).
- Refusals are plain English sentences: the plugin shows them as they are.

## Master (`packages/apps/master`)

A Readable app with one module, `listing`.

```
models/Listing.ts         address, host, name, desc, players, max, version, locked, seenAt
services/Listings.ts      list (seen in the last 90 s), announce (probe over UDP, then upsert)
controllers/Listing.ts    GET /listings, POST /listings { port } with the caller's address
```

- `.env.example` holds its environment; `DATABASE_URL=sqlite:master.db` is enough, listings are rebuilt from
  heartbeats within a minute after a restart.
- An address may list at most eight servers.
