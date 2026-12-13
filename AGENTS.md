# VIMP — agent guide

VIMP is multiplayer for VODKA, the Xbox Series compatibility layer for Windows. It never changes VODKA: a ViceHook
plugin goes into VODKA's `mods` folder, and a desktop launcher lists servers and points the plugin at one. pnpm monorepo:

| Package | What it is | Port |
|---|---|---|
| `packages/apps/mod` (`@vimp/mod`) | the in-game plugin, Rust `cdylib` shipped as `VIMP.asi`: reads the local player, sends it to the server, keeps one ghost ped per remote player | — |
| `packages/apps/server` (`@vimp/server`) | the game server: relays player states over UDP at 15 Hz, announces itself to master lists | UDP 7788 |
| `packages/apps/master` (`@vimp/master`) | the master list on `@pollium/readable`: servers announce, launchers read | 7787 |
| `packages/apps/launcher` (`@vimp/launcher`) | the desktop backend on `@pollium/readable`: profile, saved servers, browsing, hosting, the game link; serves the web | 7790 (127.0.0.1) |
| `packages/apps/web` (`@vimp/web`) | the launcher window: React + Vite + Tailwind on HeroUI, mounted by `@pollium/readable-react` | 5178 in dev |
| `packages/apps/desktop` (`@vimp/desktop`) | the Electron shell: a frameless window with its own title bar; spawns the bundled launcher (`resources\vimp`) and loads it; built into an NSIS installer by the release workflow | — |
| `packages/apps/landing` (`@vimp/landing`) | the public landing page: React + Vite, static build; Download points at `releases/latest/download/VIMP-Setup.exe` | 5179 in dev |
| `packages/apps/docs` (`@vimp/docs`) | the documentation site: Fumadocs on Next.js, content in `content/docs` as MDX | 5180 in dev |
| `packages/shared/contracts` (`@vimp/contracts`) | the UDP wire messages, every route, error table and gateway | — |
| `packages/shared/udp` (`@vimp/udp`) | addresses, the JSON codec, server info queries and LAN discovery | — |

The HTTP apps follow Readable's guide at `node_modules/@pollium/readable/AGENTS.md`; the web follows
`node_modules/@pollium/readable-react/AGENTS.md`.

## How data flows

```
launcher web ── /api ──▶ launcher ── writes ──▶ <VODKA>\mods\VIMP\connect.json ──▶ VIMP.asi (re-reads every second)
             ◀─ /api/game/live ── GameWatch ◀── reads ── <VODKA>\mods\VIMP\status.json ◀── VIMP.asi
VIMP.asi ◀── UDP JSON ──▶ game server ── POST /listings ──▶ master ◀── GET /listings ── launcher
```

- The plugin is the only part inside the game. Joining another server while the game runs is a write to
  `connect.json`; only installing or updating the plugin needs the game closed.
- The wire format is `docs/protocol.md`. `packages/shared/contracts/src/wire/messages.ts` and
  `packages/apps/mod/src/proto.rs` must stay identical.
- The master lists a server only after it answered an info query over UDP.

## Commands

```
pnpm install
pnpm dev                                      # launcher api + web on http://localhost:5178
pnpm typecheck && pnpm lint && pnpm test      # the gates a change must pass
pnpm package                                  # package\VIMP + zip, Node bundled
cd packages/apps/<name> && npx vitest run     # one package; never from the repo root
```

This file is a router, not a manual. Read the file that matches your task before writing code.

| If you are going to… | Read |
|---|---|
| Work on the in-game plugin | [.agents/mod.md](.agents/mod.md) |
| Work on the game server, the master or the wire protocol | [.agents/server.md](.agents/server.md) |
| Work on the launcher api or the web | [.agents/launcher.md](.agents/launcher.md) |
| Write or run tests | [.agents/testing.md](.agents/testing.md) |

## Things that will otherwise burn an hour

- **The server package uses relative imports.** The launcher runs `GameServer` in process by importing its source,
  and an `@/` import there would resolve to the launcher's own `src`.
- **A type imported from a CommonJS package needs `import type`** (`WebSocket` from `@fastify/websocket`,
  `FastifyInstance`). Vitest forgives it; the bundled launcher fails at boot with a missing named export.
- **The first test run of an app takes about a minute**: typia's transform has a cold cache, hence `hookTimeout`.
- **Spawning only works on game build 1.0.2.1.** ViceHook's `spawnPed`/`spawnVehicle` refuse any other build.
- **Never spawn threads in the plugin.** The layer runs title callbacks on new threads; everything runs on the
  ViceHook script fiber with non-blocking sockets.

Code style: 4-space indent, single quotes, semicolons, `if(` / `}else{` / `try{` with no space, `interface Name{`,
private `#fields`, no comments, English identifiers and copy.
