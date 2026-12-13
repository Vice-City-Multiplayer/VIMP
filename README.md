# VODKA-MP

Multiplayer for **VODKA**, the Xbox Series compatibility layer for Windows. VODKA-MP is a separate project and never
changes VODKA: it drops one plugin (`VodkaMP.asi`) into VODKA's `mods` folder and ships a launcher with a server list.

```
┌──────────── Launcher window (React) ─────────┐  /api   ┌──── Launcher (Readable, 127.0.0.1) ──┐
│ Internet · Local network · Saved · Host      │◄───────►│ profile, saved, browse, hosting, game│
└──────────────────────────────────────────────┘         └──────┬──────────────────────┬────────┘
                                         connect.json / status.json                    │ GET /listings
┌──────────── Game (VODKA + ViceHook) ─────────┐         ┌──────▼───────┐       ┌──────▼──────────┐
│ VodkaMP.asi: sends you, draws everyone else  │◄─ UDP ─►│ Game server  │──────►│ Master list     │
└──────────────────────────────────────────────┘         └──────────────┘ POST  └─────────────────┘
```

## How it hooks into VODKA

- VODKA loads `.asi` files from its `mods` folder through **ViceHook**, the same loader Kerosene uses.
- `VodkaMP.asi` uses ViceHook's API (`nativeCall`, `spawnPed`, `spawnVehicle`, `drawText`, …). It touches no game or
  VODKA files.
- The launcher only copies `VodkaMP.asi` into `mods`, writes `mods\VodkaMP\connect.json` and reads
  `mods\VodkaMP\status.json`.
- The plugin re-reads `connect.json` every second, so you can **switch servers while the game runs**. Only installing or
  updating the plugin needs the game closed.

## Playing

1. Unzip `VODKA-MP-x.y.z.zip` anywhere.
2. Open `VODKA-MP.vbs`. A window with the server list opens.
3. Type your name, pick a server and press **Join**. If the game is closed, the VODKA launcher opens: press **Play** as
   usual and you join once the world loads.

VODKA is found on its own in `%LOCALAPPDATA%\VODKA`; set another folder in **Settings**.

## Hosting

- From the launcher: **Host a server**. The server stops when the launcher closes.
- Dedicated, no game needed: `Dedicated server.cmd`, configured by `server.json` (copied from `server.example.json`).
- The default port is **UDP 7788**. To play over the internet, forward it on your router.
- Servers on your local network show up on their own.

## Master list (the Internet tab)

Someone has to run one, on a VPS for example:

```
cd packages/apps/master
cp .env.example .env
pnpm start
```

The public master runs at `http://rodyherrera.com:20038` and is the default in the launcher and in
`server.example.json`. Game servers announce themselves with `"masters": [...]` in `server.json`, or with **Announce**
in the launcher. Players can add more URLs under **Settings → Master lists**. A master only lists servers it can reach
over UDP.

Servers declare the host players should use: `"publicHost"` in `server.json`, or the public IPv4 detected through
api.ipify.org. Without either, the master lists the address the announcement came from.

## Development

Requirements: Node 22+, pnpm 10, Rust (MSVC).

```
pnpm install
pnpm dev                                    # launcher api + web on http://localhost:5178
pnpm typecheck && pnpm lint && pnpm test    # the gates
pnpm package                                # package\VODKA-MP + zip, with Node bundled
```

| Package | What it is |
|---|---|
| `packages/apps/mod` | the in-game plugin, Rust |
| `packages/apps/server` | the UDP game server |
| `packages/apps/master` | the master list, on [`@pollium/readable`](https://github.com/Pollium/Readable) |
| `packages/apps/launcher` | the launcher backend, on `@pollium/readable` |
| `packages/apps/web` | the launcher window, on `@pollium/readable-react` + HeroUI |
| `packages/shared/contracts` | wire messages, routes, error tables and gateways |
| `packages/shared/udp` | the codec, server queries and LAN discovery |

`AGENTS.md` describes the architecture and the rules for working on it; `docs/protocol.md` describes the wire format.

## Status and limits (v0.2)

- Syncs each player's **position, heading and vehicle**. Other players show up as ghosts (invincible peds) with their
  name above them.
- Ghosts slide: animations, shooting and damage are not synced yet.
- Missions, traffic and NPCs stay local to each player.
- ViceHook can only spawn peds and vehicles on game build **1.0.2.1**; the launcher tells you when yours is not.
- Every player needs their own copy of the game and of VODKA.
