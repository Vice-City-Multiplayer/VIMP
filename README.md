# SixM - The GTA VI Multiplayer for VODKA

Play online with other people on **VODKA**, the Xbox Series compatibility layer for Windows. Install it, pick a server, press Join.

**[Download the latest release](https://github.com/rodyherrera/SixM/releases/latest)**

## Hosting a server

On a Linux VPS with [Node.js 22+](https://nodejs.org):

```sh
VERSION=0.3.0   # the latest release
curl -LO https://github.com/rodyherrera/SixM/releases/download/v$VERSION/SixM-$VERSION.zip
unzip SixM-$VERSION.zip && cd SixM
cp server.example.json server.json   # edit "name"; add "publicHost" if you use a domain
sudo ufw allow 7788/udp
node server/server.js
```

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
  "publicHost": "play.example.com"
}
```

`publicHost`, `desc` and `password` are optional. Without `publicHost`, the server uses the VPS public IP; without
`password`, anyone can join.

Leave `masters` as it is: it is the central list the launcher uses by default to find servers, so changing it hides
your server from players.

Your server shows up in the **Internet** tab of every player. To keep it running after you log out, use a systemd
service, `tmux` or `pm2`.
