# VIMP - The GTA VI Multiplayer

<p align="center">
  <a href="https://docs.getvimp.com"><img src="https://img.shields.io/badge/Docs-docs.getvimp.com-0b0c0e?style=for-the-badge&logo=readthedocs&logoColor=white" alt="Read the documentation"></a>
  <a href="https://discord.gg/Tv7yppXmz"><img src="https://img.shields.io/badge/Discord-Join%20the%20server-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="Join the Discord server"></a>
</p>

<p align="center">
  <img src="docs/images/launcher.png" alt="The VIMP launcher in dark mode, listing servers with their mods, players and ping" width="900">
</p>
<p align="center"><sub>The server list in the launcher. Server names and numbers in this screenshot are mockup data.</sub></p>

Play online with other people on **VODKA**, the Xbox Series compatibility layer for Windows. Install it, pick a server, press Join.

**[Download the latest release](https://github.com/Vice-City-Multiplayer/VIMP/releases/latest)**

## Hosting a server

On a Linux VPS with [Node.js 22+](https://nodejs.org) or Docker, one command installs the server, opens port 7788 in
ufw and starts it as a service (it also updates an existing install and keeps your `server.json`):

```sh
curl -fsSL https://getvimp.com/install.sh | sudo VIMP_NAME="My server" VIMP_HOST=play.example.com bash
```

All settings are optional: `VIMP_NAME`, `VIMP_HOST` (your domain or IP), `VIMP_PORT`, `VIMP_MAX` (up to 2000),
`VIMP_PASSWORD`, `VIMP_DIR` (default `/opt/vimp-server`), `VIMP_VERSION` (e.g. `v0.8.1`) and `VIMP_START`
(`service`, `foreground` or `no`). Logs: `journalctl -u vimp-server -f`, or `docker logs -f vimp-server` when it
runs in Docker.

`server.json`:

```json
{
  "name": "My VIMP server",
  "desc": "",
  "motd": "Welcome!",
  "port": 7788,
  "max": 16,
  "password": "",
  "masters": ["https://masters.getvimp.com"],
  "publicHost": "play.example.com",
  "spawn": { "p": [-1034.5, -2733.2, 13.8], "h": 90 }
}
```

`publicHost`, `desc` and `password` are optional. Without `publicHost`, the server uses the VPS public IP; without
`password`, anyone can join.

`spawn` is optional too: players start there when they join and after they die. To get the numbers, stand where you
want them in game, press `T` and type `/pos`; the line also lands in `VODKA\mods\VIMP\VIMP.log`.

In game, `/tp <name>` takes you to a player, or into their vehicle as a passenger when they are driving.
`/help` lists every command.

To test a server alone, `pnpm bots --server <host> --mode walk --near <your name>` fills it with bots; see
[docs/bots.md](docs/bots.md).

`tunables.json` (optional, next to `server.json`) holds the balance values of the example resources, such as rewards,
prizes and intervals, and is reloaded while the server runs, no restart needed. A starting point with every key is
[examples/tunables.json](examples/tunables.json); see [docs/tunables.md](docs/tunables.md).

Leave `masters` as it is: it is the central list the launcher uses by default to find servers, so changing it hides
your server from players.

Your server shows up in the **Internet** tab of every player.

## Uploading mods to a server

Put each mod in its own folder next to `server.json`; its files are copied into the player's `VODKA\mods` on Join:

```
resources/
  Weather/
    resource.json      {"version": "1.0.0"}
    Weather.asi
    Weather/config.ini
```

Players accept the list once per version, downloads are cached, and their own mods are set aside while they play on
your server. Mods are native code: only ship ones you trust.

### Server scripts

A resource can also run JavaScript on the server: list the files in `resource.json` as `"server": ["main.js"]` and
use the `vimp` API to react to players and drive the game. Server scripts are never sent to players. See
[docs/scripting.md](docs/scripting.md) and the examples in `examples/resources`.

## Architecture

```mermaid
flowchart LR
    subgraph PC["Player's PC"]
        L["VIMP launcher"]
        subgraph G["GTA VI on VODKA"]
            P["VIMP.asi plugin"]
        end
        L -- "connect.json: server to join" --> P
        P -- "status.json: game state" --> L
    end

    S["Game server<br/>UDP 7788"]
    M["Master list"]

    P <-- "positions and chat (UDP)" --> S
    S -- "announces itself (HTTPS)" --> M
    M -. "checks it is reachable (UDP)" .-> S
    L -- "gets the server list (HTTPS)" --> M
    L -. "asks name and players (UDP)" .-> S
```

## License

VIMP is licensed under the [Apache License 2.0](LICENSE). You can use, change and share it, also commercially, as
long as forks and redistributions keep the [NOTICE](NOTICE) file and credit the original author, Rodolfo Herrera
Hernandez, with a link to https://github.com/Vice-City-Multiplayer/VIMP.
