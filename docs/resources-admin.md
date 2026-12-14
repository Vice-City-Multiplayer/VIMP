# Example resources: admin and welcome

Two server-side resources in `examples/resources/`. Copy the folders into your server's `resources/` directory. They
use only the scripting API in [scripting.md](scripting.md) and [scripting-ui.md](scripting-ui.md).

## admin

Staff roles, moderation commands and a chat filter.

### Roles

Roles are lists of player names in `config.json`:

```json
{ "roles": { "admin": ["Alice"], "mod": ["Bob"] } }
```

A name that is not listed is a plain player. Names are compared case-insensitively. `/setrole` writes a runtime
override to `vimp.storage` (`data/admin.json`), which wins over `config.json`; `player` removes a listed role.

Roles follow the player name, and the server does not authenticate names. Anyone who joins with a staff name gets that
role, so use this where names are protected some other way, or treat it as a convenience for trusted servers.

### Commands

| Command | Who | Does |
|---|---|---|
| `/kick <player> [reason]` | staff | kicks a player |
| `/ban <player> [minutes] [reason]` | staff | bans by name (works for offline names), permanent without minutes |
| `/unban <name>` | staff | lifts a ban |
| `/mute <player> [minutes] [reason]` | staff | cancels the player's chat |
| `/unmute <player>` | staff | |
| `/tp <player>`, `/goto <player>` | staff | the staff member goes to the target |
| `/bring <player>` | staff | the target goes to the staff member |
| `/setrole <name> <admin\|mod\|player>` | admin | runtime role override |
| `/staff` | everyone | lists the staff that is online |

Anyone else gets "You have no permission to use /name." Mods cannot kick, ban, mute or bring an admin, and nobody can
act on themselves. Players are found by id, exact name or unique name prefix. Bans and mutes live in storage and
survive a restart; timed ones expire on their own. A banned name is kicked in `playerJoin` with the reason. Every staff
action is written with `console.log` as `[staff] Name (role) action`.

The mod handles `/tp`, `/pos`, `/spawn`, `/help`, `/look`, `/scripts` and `/ui-test` on the client (see
`packages/apps/mod/src/spawn.rs`), so a server never sees them from a real client: `/tp` is the mod's own teleport and
works for everyone. Staff should use `/goto`. The server-side `/tp` is kept for clients and bots that send it.

### Chat filter

`config.json` `chat`:

| Key | Meaning |
|---|---|
| `maxMessages`, `windowMs` | more than this many messages in the window is spam |
| `repeatLimit`, `repeatWindowMs` | the same text (ignoring case and spacing) more often than this is repeated |
| `blockedWords` | whole words that cancel the message, case-insensitive |
| `exemptStaff` | staff skip the spam and word filters (mutes still apply) |

The sender is told why the message was cancelled. Cancelling is synchronous. Spam history is dropped when a player
leaves.

### Handshake with other resources

Another resource asks who is staff by emitting `admin:isStaff` with `(requestId, name)`. The admin resource answers
with `vimp.emit('admin:staff', requestId, name, role)`, where `role` is `'admin'`, `'mod'` or `null`. Every resource,
the asker included, receives that event.

```js
vimp.on('admin:staff', (requestId, name, role) => { /* match requestId */ });
vimp.emit('admin:isStaff', 'req-1', 'Alice');
```

## welcome

On every join the player gets a toast, a chat line with their name and a menu built with `player.ui.menu`. A first-time
player (remembered by name in `vimp.storage`) gets the `toastFirst` and `chatFirst` texts instead. Picking Rules,
Commands or Keys prints that list in chat; `/rules` prints the rules and `/welcome` reopens the menu. All text is in
`config.json`; `{name}` and `{online}` are replaced.

The key hints match the mod (`packages/apps/mod/src/input.rs`): T opens the chat, Enter sends, Esc cancels, hold Shift
for the player list (Shift with Page Up or Page Down scrolls it), H takes a seat in the nearest player's vehicle or
gets you out, and menus use Up, Down, Enter and Esc. `/help` is answered by the mod itself, so the menu cannot replace
it. There is no F4 menu in this repository, so no hint mentions one; add it to `config.json` if your build has it.

## Tests

`packages/apps/server/src/modules/scripting/tests/adminResources.test.ts` runs both resources with the scripting
`FakeHost`: permissions, ban on rejoin (also after a restart), expiry, mute, spam filter, teleports, the handshake and
the welcome flow.
