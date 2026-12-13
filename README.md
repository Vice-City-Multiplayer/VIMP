# VODKA-MP

Multijugador para **VODKA** (la capa de compatibilidad basada en larp). Es un proyecto aparte: **no modifica VODKA**. Solo añade un mod (`VodkaMP.asi`) a la carpeta `mods` de VODKA y un launcher con la lista de servidores.

```
┌──────────── Launcher (TypeScript) ────────────┐        ┌──── Lista maestra (TS) ────┐
│ lista Internet / Red local / Favoritos        │◄─HTTP──│ /api/servers               │
│ "Unirse" → escribe mods\VodkaMP\connect.json  │        │ /api/heartbeat ◄─ servidor │
└──────────────┬────────────────────────────────┘        └────────────────────────────┘
               │ archivo (el mod lo relee cada segundo)
┌──────────────▼─── Juego (VODKA + ViceHook) ───┐  UDP   ┌──── Servidor (TS) ─────────┐
│ VodkaMP.asi (Rust): envía tu posición,        │◄──────►│ reenvía estados a 15 Hz    │
│ crea un "fantasma" por cada jugador remoto    │ JSON   │ contraseña, límite, kicks  │
└───────────────────────────────────────────────┘        └────────────────────────────┘
```

## Cómo se acopla a VODKA

- VODKA carga los `.asi` de su carpeta `mods` mediante **ViceHook** (el mismo cargador que usa Kerosene).
- `VodkaMP.asi` usa la API de ViceHook (`nativeCall`, `spawnPed`, `spawnVehicle`, `drawText`, ...). No toca archivos del juego ni de VODKA.
- El launcher solo hace tres cosas en la carpeta de VODKA: copiar `VodkaMP.asi` a `mods`, escribir `mods\VodkaMP\connect.json` y leer `mods\VodkaMP\status.json`.
- Como el mod relee `connect.json`, **puedes cambiar de servidor con el juego abierto**. Solo hay que cerrar el juego para instalar o actualizar el mod.

## Uso (jugador)

1. Descomprime `VODKA-MP-x.y.z.zip` donde quieras.
2. Abre `VODKA-MP.vbs`. Se abre una ventana con la lista de servidores.
3. Escribe tu nombre, elige un servidor y pulsa **Unirse**. Si el juego está cerrado, se abre el launcher de VODKA: pulsa **Jugar** como siempre. Al entrar al mundo te conectas solo.

La carpeta de VODKA se detecta sola (`%LOCALAPPDATA%\VODKA`). Si la tienes en otro sitio, indícala en **Ajustes**.

## Crear un servidor

- Desde el launcher: pestaña **Crear servidor**. El servidor se detiene al cerrar el launcher.
- Servidor dedicado (sin juego): `Servidor.cmd`, que usa `server.json` (se crea desde `server.example.json`).
- Puerto por defecto **UDP 7788**. Para jugar por internet hay que redirigir ese puerto en el router.
- En la red local los servidores aparecen solos (descubrimiento por broadcast).

## Lista maestra (pestaña Internet)

Alguien tiene que alojarla, por ejemplo en un VPS:

```
node app/src/master.js --port 7787
```

Los servidores se anuncian con `"masters": ["http://tu-vps:7787"]` en `server.json` (o marcando **Público** en el launcher). Los jugadores añaden la misma URL en **Ajustes → Listas maestras**. La lista solo publica servidores a los que puede llegar por UDP.

## Desarrollo

Requisitos: Rust (MSVC) y Node 22+.

```powershell
cd client; cargo test; cargo build --release          # → target\release\vodka_mp.dll (= VodkaMP.asi)
cd ts; npm install; npm test                          # servidor, master, launcher + tests e2e
npm run launcher                                      # launcher en modo desarrollo
powershell -File scripts\package.ps1 -NodeDir <node>  # carpeta lista + zip en package\
```

| Carpeta | Contenido |
|---|---|
| `client/` | Mod del juego en Rust (`cdylib`), sin hilos: todo corre en el script de ViceHook. |
| `ts/src/protocol.ts` | Protocolo UDP (debe coincidir con `client/src/proto.rs`). |
| `ts/src/server.ts` | Servidor de juego. |
| `ts/src/master.ts` | Lista maestra HTTP. |
| `ts/src/launcher/` | Launcher: API local + interfaz web (se abre como ventana de Edge). |
| `docs/protocol.md` | Mensajes del protocolo. |

## Estado y límites (v0.1)

- Sincroniza **posición, rumbo y vehículo** de cada jugador. Los demás aparecen como "fantasmas" (peds invencibles) con su nombre encima.
- Los fantasmas se deslizan: todavía no se sincronizan animaciones, disparos ni daño.
- Misiones, tráfico y NPCs siguen siendo de cada jugador.
- ViceHook solo puede crear peds y vehículos en el build **1.0.2.1** del juego. El launcher avisa si no es compatible.
- Cada jugador necesita su propia copia del juego y de VODKA.
