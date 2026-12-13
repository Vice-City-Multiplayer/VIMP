# Testing

Vitest in every TypeScript package, through each package's `vite.config.ts`, so tests run the same typia transform as
the build. `cargo test` for the plugin.

```
pnpm test                                     # every package, one at a time
cd packages/apps/launcher && npx vitest run   # one package; never from the repo root
```

- **Game server**: real UDP sockets on 127.0.0.1 with `tests/fake-client.ts`; no mocks.
- **Master**: `useApp()` on `sqlite::memory:` with a real `GameServer` answering the probe.
- **Launcher**: `useApp()` on `sqlite::memory:`; `tests/setup.ts` points `VMP_VODKA_DIR` at a temporary fake VODKA
  folder and `VMP_PLUGIN` at a fake plugin. `VodkaInstall.isRunning` and `open` are stubbed per test, since they
  reach the real process list and start programs; a master list is stubbed with `vi.spyOn(globalThis, 'fetch')`.
- **udp**: a tiny dgram responder.

## Do NOT

- No test may touch `%LOCALAPPDATA%\VODKA` or `%APPDATA%\VODKA-MP`: always go through the `VMP_*` overrides.
- Never put a `.test.ts` in `controllers/`, `models/` or `gateways/`: discovery loads every default export there.
- A test must be able to fail: if inverting the condition under test would not break it, rewrite it.
