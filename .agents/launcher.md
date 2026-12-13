# The launcher and its web

## Launcher api (`packages/apps/launcher`)

A Readable app on SQLite at `%APPDATA%\SixM\launcher.db`, listening on 127.0.0.1:7790 only. In the package it
serves `web/` too and opens itself as an Edge app window; it quits 20 s after the last window closes.

```
src/server.ts                      environment defaults, listen(), the window, hosted server stopped on exit
src/core/Application.ts            readable({ modules: import.meta.glob(...) }) plus the web assets
src/shared/config.ts               SIXM_* overrides: data dir, VODKA dir, plugin file, web dir, desktop mode
src/modules/profile/               the one Profile row: name, VODKA folder, name tags, master lists, last host settings
src/modules/saved/                 SavedServer rows: favorites, and the last 12 servers joined
src/modules/browse/                GET /api/browse?source=internet|lan|saved → rows probed over UDP
src/modules/game/                  the link to the plugin: install, join, leave, open VODKA; /api/game/live
src/modules/hosting/               one in-process GameServer with the last 60 log lines
```

- `GameWatch` reads the game state every second only while a window is connected, and emits `game.changed` when it
  changes; `GameGateway` sends it as `game.state`.
- The plugin is replaced only while the game is closed (`Game::GameRunning` otherwise).
- `status.json` older than five seconds means the game is not running the plugin.

## Web (`packages/apps/web`)

React 19 + Vite + Tailwind v4 on HeroUI, on `@pollium/readable-react`. English copy, light or dark following the
system (`shared/theme/scheme.ts` sets `.dark`/`.light` on `<html>`; tokens live in `assets/styles/index.css`).

```
src/main.tsx                                mount({ pages, frame: AppFrame, copy: appCopy })
src/app/frames/AppFrame                     title bar (tabs, page slot, window controls), page, game status line; G then S/H/, jumps
src/modules/browse/pages/public/            /: the ServerBrowser; All, Local network and Saved are choices in its menu
src/modules/hosting/pages/public/host       the host form and its log
src/modules/profile/pages/public/settings   nickname, folder, master lists, name tags, install checks
src/modules/game/hooks/use-live-game.ts     useQuery(gameRoutes.read) fed by gameGateway
src/shared/copy/                            the app's error copy and the Game and Hosting tables' copy
```

- Routes carry `/api`, so `vite.config.ts` uses `apiPrefix: '/api'` and `mount` gets the page's origin.
- A page puts its toolbar in the title bar with `<TitleSlot>`; anything that scrolls uses `ScrollArea`.
- Style: `@/` imports, kebab-case file names except `Component/index.tsx`, no comments, no `!important`.

## Checking your work

- `pnpm typecheck`, `pnpm lint`, `npx vite build` in `packages/apps/web`.
- `pnpm dev`, then open http://localhost:5178. Set `SIXM_VODKA_DIR` to a folder with an empty `vodka.exe` so a test
  never touches the real VODKA install.
