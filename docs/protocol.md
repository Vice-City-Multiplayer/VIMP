# Protocolo VODKA-MP (v1)

JSON en datagramas UDP. Puerto por defecto 7788. Cada mensaje lleva `t` (tipo).

## Cliente → servidor

| `t` | Campos | Cuándo |
|---|---|---|
| `hello` | `v` (versión de protocolo), `name`, `pw?` | cada 1 s hasta recibir `welcome` |
| `st` | `s` (secuencia), `st` (estado) | 15 Hz |
| `ping` | `c` (ms del cliente) | cada 2 s |
| `bye` | | al desconectar |
| `info` | `n?` (nonce) | launcher / lista maestra |

Estado (`st`):

```json
{ "p": [x, y, z], "h": 90.0, "m": "<modelo hex>",
  "veh": { "m": "<modelo hex>", "p": [x, y, z], "r": [pitch, roll, yaw] } }
```

`veh` se omite cuando el jugador va a pie.

## Servidor → cliente

| `t` | Campos |
|---|---|
| `welcome` | `id`, `server` (nombre), `motd` |
| `deny` | `reason` |
| `snap` | `pl`: lista de `{ id, n, ...estado }` (como máximo 6 por datagrama) |
| `join` / `left` | `id`, `name` |
| `pong` | `c` (el mismo que envió el cliente) |
| `info` | `n`, `name`, `desc`, `players`, `max`, `ver`, `proto`, `pw`, `names` |

## Reglas

- Si un jugador pasa 10 s sin enviar nada, el servidor lo desconecta.
- Cada jugador puede enviar como máximo 60 mensajes por segundo.
- Los estados con coordenadas no finitas o fuera de ±100000, o con modelos que no son hex, se descartan.
- Los nombres repetidos reciben un sufijo `#2`, `#3`...

## Lista maestra (HTTP)

- `POST /api/heartbeat` `{ "port": 7788, ... }`: la IP se toma de la conexión. El master consulta `info` por UDP antes de listar el servidor.
- `GET /api/servers` → `{ "servers": [{ "address", "name", "players", "max", "pw", ... }] }`. Las entradas caducan a los 90 s sin heartbeat.
