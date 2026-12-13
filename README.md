# SixM - The GTA VI Multiplayer for VODKA

Play online with other people on **VODKA**, the Xbox Series compatibility layer for Windows. Install it, pick a server, press Join.

**[Download the latest release](https://github.com/rodyherrera/SixM/releases/latest)**

## Hosting a server

On a Linux VPS with [Node.js 22+](https://nodejs.org) (the game is not needed):

```sh
VERSION=0.3.0   # the latest release
curl -LO https://github.com/rodyherrera/SixM/releases/download/v$VERSION/SixM-$VERSION.zip
unzip SixM-$VERSION.zip && cd SixM
cp server.example.json server.json   # edit "name"; add "publicHost" if you use a domain
sudo ufw allow 7788/udp
node server/server.js
```

Your server shows up in the **Internet** tab of every player. To keep it running after you log out, use a systemd
service, `tmux` or `pm2`.
