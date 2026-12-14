import { Player } from '../contracts/player';
import { Look } from '@vimp/contracts/wire/look';

export const LOOK_GAP_MS = 200;
export const LOOK_REPLIES_PER_SECOND = 20;

const isPaired = (values: number[]) => values.length % 2 === 0;

export const isValidLook = (look: Look) => isPaired(look.c) && isPaired(look.p);

export const sameLook = (a: Look | null, b: Look) => a !== null && a.m.toLowerCase() === b.m.toLowerCase() && a.c.join() === b.c.join() && a.p.join() === b.p.join();

export const normalLook = (look: Look): Look => ({ m: look.m.toLowerCase(), c: [...look.c], p: [...look.p] });

export const modelLook = (model: string): Look => ({ m: model.replace(/^0x/i, '').toLowerCase(), c: [], p: [] });

export default class Looks{
    accept(player: Player, look: Look, now: number){
        if(now - (player.lookAt ?? 0) < LOOK_GAP_MS) return false;
        player.lookAt = now;
        return this.store(player, look);
    }

    store(player: Player, look: Look){
        if(!isValidLook(look)) return false;
        if(sameLook(player.look ?? null, look)) return false;
        player.look = normalLook(look);
        player.lv = ((player.lv ?? 0) + 1) >>> 0 || 1;
        return true;
    }

    reply(player: Player, wanted: Player | undefined){
        if(!wanted || !wanted.look || wanted.id === player.id) return null;
        return { t: 'look' as const, id: wanted.id, lv: wanted.lv ?? 0, look: wanted.look };
    }
}
