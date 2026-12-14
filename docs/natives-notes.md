# Natives notes

## Poses and animations

Source: the native table (hash, name, parameter letters, confidence). No game traffic was looked at.

| Native | Use | Confidence |
|---|---|---|
| `IS_PED_DUCKING` | crouch | inferred-medium |
| `IS_PED_RAGDOLL` | ragdoll | corroborated |
| `GET_PED_IS_DOING_COMBAT_ROLL` | roll | inferred-medium |
| `IS_PED_GOING_INTO_COVER`, `IS_PED_AIMING_FROM_COVER` | cover | corroborated (return `i`; read as low-byte bool) |
| `GET_IS_TASK_ACTIVE(ped, 287)` | cover, extra signal | corroborated native, task id 287 is a guess |
| `IS_PED_GETTING_INTO_A_VEHICLE`, `IS_PED_ENTERING_ANY_TRANSPORT` | enter | corroborated |
| `GET_VEHICLE_PED_IS_ENTERING`, `GET_SEAT_PED_IS_TRYING_TO_ENTER` | boarding info | corroborated |
| `IS_PED_RELOADING`, `IS_PED_IN_MELEE_COMBAT` | reload, melee | corroborated |
| `GET_GAMEPLAY_CAM_RELATIVE_PITCH` | `ab` | corroborated |
| `SET_PED_USING_ACTION_MODE(ped, on, -1)` | weapon raise and lower | corroborated, the `-1` is a guess |
| `TASK_DUCK(ped, ms)` | ghost crouch | corroborated |
| `TASK_ENTER_VEHICLE(ped, veh, timeout, seat, speed, flags)` | ghost enter, seat -2 means any | corroborated letters, flag values guessed |
| `TASK_LEAVE_VEHICLE(ped, veh, flags, e, a, i)` | ghost exit | corroborated letters; the last three parameters are passed as null/0 (guess) |
| `TASK_PUT_PED_DIRECTLY_INTO_COVER` (`evibfbbibbb`) | ghost cover | corroborated letters, the meaning of the booleans is a guess (crouch for `low`, facing left for `left`) |
| `TASK_RELOAD_WEAPON(ped, true)` | ghost reload | corroborated |
| `SET_IK_TARGET(ped, 1, null, 0, point, 0, 300, 300)`, `SET_PED_CAN_HEAD_IK` | head toward the aim point | corroborated letters, part 1 = head and world-space offset with a null entity are guesses |

Not in the table, so not done: ragdoll playback (ghost is held in place), combat-roll playback (sprint blend instead),
a crouch-walk (walk blend), cover side readback (derived from ducking and camera yaw), vehicle door index (`d`).
Everything degrades to a normal walk or stand when a native does nothing; each pose change is logged to `VIMP.log`
("VIMP pose local ..." and "VIMP ghost <name> pose ...").
