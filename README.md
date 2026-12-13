# SixM

Multiplayer for **VODKA**, the Xbox Series compatibility layer for Windows. SixM is a separate project and never
changes VODKA: it drops one plugin (`SixM.asi`) into VODKA's `mods` folder and ships a launcher with a server list.

```
┌──────────── Launcher window (React) ─────────┐  /api   ┌──── Launcher (Readable, 127.0.0.1) ──┐
│ Internet · Local network · Saved · Host      │◄───────►│ profile, saved, browse, hosting, game│
└──────────────────────────────────────────────┘         └──────┬──────────────────────┬────────┘
                                         connect.json / status.json                    │ GET /listings
┌──────────── Game (VODKA + ViceHook) ─────────┐         ┌──────▼───────┐       ┌──────▼──────────┐
│ SixM.asi: sends you, draws everyone else  │◄─ UDP ─►│ Game server  │──────►│ Master list     │
└──────────────────────────────────────────────┘         └──────────────┘ POST  └─────────────────┘
```

## How it hooks into VODKA

- VODKA loads `.asi` files from its `mods` folder through **ViceHook**, the same loader Kerosene uses.
- `SixM.asi` uses ViceHook's API (`nativeCall`, `spawnPed`, `spawnVehicle`, `drawText`, …). It touches no game or
  VODKA files.
- The launcher only copies `SixM.asi` into `mods`, writes `mods\SixM\connect.json` and reads
  `mods\SixM\status.json`.
- The plugin re-reads `connect.json` every second, so you can **switch servers while the game runs**. Only installing or
  updating the plugin needs the game closed.

## Playing

1. Download `SixM-Setup-x.y.z.exe` from [sixm.rodyherrera.com](https://sixm.rodyherrera.com) (the latest GitHub
   release) and install it.
2. Open **SixM**. A window with the server list opens. SixM picks a player name for you; change it at the bottom of
   the sidebar.
3. Pick a server and press **Join**. If the game is closed, the VODKA launcher opens: press **Play** as
   usual and you join once the world loads.

VODKA is found on its own in `%LOCALAPPDATA%\VODKA`; set another folder in **Settings**. When a newer release is out,
a banner at the top of the window links to its installer.

`SixM-x.y.z.zip` holds the same runtime without the window: open `SixM.vbs` for the launcher in an Edge window, or use
it for a dedicated server.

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

The public master runs at `https://sixm.server.rodyherrera.com` and is the default in the launcher and in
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
pnpm package                                # package\SixM + zip, with Node bundled
pnpm --filter @sixm/desktop build && pnpm --filter @sixm/desktop dist   # package\desktop\SixM-Setup-x.y.z.exe
```

Publishing a GitHub release runs `.github/workflows/release.yml`: it builds everything on Windows and attaches
`SixM-Setup-x.y.z.exe` and `SixM-x.y.z.zip` to the release. The tag (`v0.3.0`) sets the installer's version.

| Package | What it is |
|---|---|
| `packages/apps/mod` | the in-game plugin, Rust |
| `packages/apps/server` | the UDP game server |
| `packages/apps/master` | the master list, on [`@pollium/readable`](https://github.com/Pollium/Readable) |
| `packages/apps/launcher` | the launcher backend, on `@pollium/readable` |
| `packages/apps/web` | the launcher window, on `@pollium/readable-react` + HeroUI |
| `packages/apps/desktop` | the Electron window: frameless, starts the launcher and loads its page |
| `packages/shared/contracts` | wire messages, routes, error tables and gateways |
| `packages/shared/udp` | the codec, server queries and LAN discovery |

`AGENTS.md` describes the architecture and the rules for working on it; `docs/protocol.md` describes the wire format.

## Status and limits (v0.3)

- Syncs each player's **position, heading and vehicle**. Other players show up as ghosts (invincible peds) with their
  name above them.
- Ghosts slide: animations, shooting and damage are not synced yet.
- Missions, traffic and NPCs stay local to each player.
- ViceHook can only spawn peds and vehicles on game build **1.0.2.1**; the launcher tells you when yours is not.
- Every player needs their own copy of the game and of VODKA.
