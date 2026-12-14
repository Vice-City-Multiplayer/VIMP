# Poses and animations

Poses ride on the normal player state (`st`). Everything is optional and additive: a peer that does not know a field
ignores it, a state without them plays as before. The owner sends state, the ghost plays the animation.

## Wire

`a` (the action) gained nine values, defined in `packages/shared/contracts/src/wire/pose.ts` and mirrored in `proto.rs`:

| `a` | Meaning | Ghost plays |
|---|---|---|
| `crouch` | ducking | `TASK_DUCK` refreshed every 1.5 s when standing still; walks while moving |
| `aim` | free aiming or firing | action mode on (weapon raised), head IK toward `aim` / `ab`, walks or runs with the owner's speed |
| `cover` | in cover, going into cover, aiming from cover | `TASK_PUT_PED_DIRECTLY_INTO_COVER` at the position, facing `h`, side from `cv` |
| `enter` | getting into a vehicle | `TASK_ENTER_VEHICLE` toward the vehicle in `bd.v` (seat `bd.s`), a seat warp when more than 12 m away |
| `exit` | just left a vehicle (held 1.4 s) | `TASK_LEAVE_VEHICLE` on the ghost's vehicle or shared seat, kept for up to 2.5 s |
| `ragdoll` | ragdolling | held in place (no ragdoll native in the dump) |
| `roll` | combat roll | sprint blend |
| `reload` | reloading | `TASK_RELOAD_WEAPON`, then the aim stance |
| `melee` | in melee combat | the aim stance (raised weapon / fists) |

Extra optional `PlayerState` fields:

| Field | Type | Meaning |
|---|---|---|
| `cv` | `left` `right` `high` `low` | cover side: `low` when ducking behind cover, `high` standing, `left`/`right` from the camera yaw while peeking |
| `ab` | -90..90, 0.5 steps | vertical aim angle in degrees (the gameplay camera's relative pitch), set while aiming, reloading or in cover |
| `bd` | `{ v?, s?, d? }` | boarding: `v` owner id of the vehicle (set when it is another player's vehicle), `s` seat (-1 driver, 0..15), `d` door index (reserved) |

Limits: the server validates ranges with typia (`ab` in -90..90, `s` in -1..15, `d` 0..15, `cv` one of four words) and
drops a state that breaks them. `fire` is ignored on ghosts while the action is `ragdoll`, `roll`, `enter`, `exit`, `climb` or `melee`.

## Priority

Local: `ragdoll > roll > exit > enter > cover > reload > aim > melee > crouch`, applied over the movement action.
`climb`, `swim`, `jump` and `fall` keep priority over everything but `ragdoll` and `roll`. `pose.rs::pick` and `overlay`.

## Transitions

A ghost clears its tasks when it leaves a task-driven layer (crouch, cover, boarding, ragdoll/roll) for a different one
(`pose.rs::needs_clear`). Entering the aim layer turns action mode on, leaving it turns it off.

## Bots

`bots --mode pose` cycles crouch, aim, cover, enter, exit every 5 s per bot (staggered), with `ab`, `cv` and `bd` filled in.

## Natives

See `docs/natives-notes.md` (heading "Poses and animations") for each native and its confidence.
