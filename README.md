# SixM - The GTA VI Multiplayer for VODKA

Play online with other people on **VODKA**, the Xbox Series compatibility layer for Windows. Install it, pick a server, press Join.

**[Download the latest release](https://github.com/rodyherrera/SixM/releases/latest)**

## Hosting a server

On a Linux VPS with [Node.js 22+](https://nodejs.org) or Docker, one command installs the server, opens port 7788 in
ufw and starts it as a service (it also updates an existing install and keeps your `server.json`):

```sh
curl -fsSL https://raw.githubusercontent.com/rodyherrera/SixM/main/scripts/install-server.sh | sudo SIXM_NAME="My server" SIXM_HOST=play.example.com bash
```

All settings are optional: `SIXM_NAME`, `SIXM_HOST` (your domain or IP), `SIXM_PORT`, `SIXM_MAX` (up to 2000),
`SIXM_PASSWORD`, `SIXM_DIR` (default `/opt/sixm-server`), `SIXM_VERSION` (e.g. `v0.8.1`) and `SIXM_START`
(`service`, `foreground` or `no`). Logs: `journalctl -u sixm-server -f`, or `docker logs -f sixm-server` when it
runs in Docker.

`server.json`:

```json
{
  "name": "My SixM server",
  "desc": "",
  "motd": "Welcome!",
  "port": 7788,
  "max": 16,
  "password": "",
  "masters": ["https://sixm.server.rodyherrera.com"],
  "publicHost": "play.example.com",
  "spawn": { "p": [-1034.5, -2733.2, 13.8], "h": 90 }
}
```

`publicHost`, `desc` and `password` are optional. Without `publicHost`, the server uses the VPS public IP; without
`password`, anyone can join.

`spawn` is optional too: players start there when they join and after they die. To get the numbers, stand where you
want them in game, press `T` and type `/pos`; the line also lands in `VODKA\mods\SixM\SixM.log`.

In game, `/tp <name>` takes you to a player, or into their vehicle as a passenger when they are driving.
`/help` lists every command.

To test a server alone, `pnpm bots --server <host> --mode walk --near <your name>` fills it with bots; see
[docs/bots.md](docs/bots.md).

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

## Architecture

```mermaid
flowchart LR
    subgraph PC["Player's PC"]
        L["SixM launcher"]
        subgraph G["GTA VI on VODKA"]
            P["SixM.asi plugin"]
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

SixM is licensed under the [Apache License 2.0](LICENSE). You can use, change and share it, also commercially, as
long as forks and redistributions keep the [NOTICE](NOTICE) file and credit the original author, Rodolfo Herrera
Hernandez, with a link to https://github.com/rodyherrera/SixM.
