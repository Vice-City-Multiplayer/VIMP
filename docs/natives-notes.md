# Natives notes

## Appearance (agent/look)

Searched `natives.tsv` for COMPONENT, VARIATION, DRAWABLE, TEXTURE, PROP, HEAD_BLEND, OUTFIT, CLOTH, PERSCHAR, ITEM,
INVENTORY. Result: no ped component, prop or head blend natives exist in the dump; the classic hashes are not
reusable either, since every VI hash differs from the old table (for example `GET_ENTITY_COORDS` here is
`0x6C660BB25792A0F9`).

Used:

| Native | Params | Confidence | Use |
|---|---|---|---|
| `GET_ENTITY_MODEL` 0x6DEF2C9A2589560C | e -> h | corroborated | local model |
| `SET_PLAYER_MODEL` 0x895CEAF912BFC7FF | i, h, b -> | corroborated | change the local model; the bool is passed as false (meaning unknown) |
| `REQUEST_MODEL` 0x9DB903CF05D701C5 | h, b | corroborated | load before the swap; bool passed as true |
| `HAS_MODEL_LOADED` 0x622A2E49ED7C4747 | h -> b | corroborated | wait for the swap |
| `IS_MODEL_VALID` 0xF848F103C6D37271, `IS_MODEL_A_PED` 0x292E82253C0F6216 | h -> b | corroborated | refuse bad models |
| `SET_MODEL_AS_NO_LONGER_NEEDED` 0xD742B065B5269106 | h | corroborated | release after the swap |
| `GET_PLAYER_INDEX` 0x26A8372BB81C7A4F | -> i | corroborated | player argument of `SET_PLAYER_MODEL` |

Candidates seen but not used (guide confidence only): `_SET_PERSCHAR_OUTFIT(h, h)` and `_GET_PERSCHAR_OUTFIT(h) -> h`
work on persistent characters by hash, not on arbitrary peds; `VI_GIVE_ITEM_TO_PED_ASYNC`,
`_INVENTORY_EQUIP_ITEM_WITH_GUID` and the `_ITEMDATABASE_*` family suggest clothing may be inventory items in this
game. The mod therefore reads hashes for classic-style component natives from `dress.json` (see `docs/appearance.md`)
so they can be tried in game without a rebuild; with no file the calls are never made.
