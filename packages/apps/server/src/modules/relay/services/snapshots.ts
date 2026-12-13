import { Player } from '../contracts/player';
import { SnapMessage, SnapPlayer } from '@vodka-mp/contracts/wire/messages';

const PLAYERS_PER_PACKET = 6;

const snapPlayerOf = (player: Player): SnapPlayer | null => {
    if(player.state === null) return null;
    return { id: player.id, n: player.name, ...player.state };
};

export const snapshotsFor = (recipient: Player, players: Player[]): SnapMessage[] => {
    const others = players
        .filter((player) => player.id !== recipient.id)
        .map(snapPlayerOf)
        .filter((snap) => snap !== null);
    const packets: SnapMessage[] = [];
    for(let start = 0; start < others.length; start += PLAYERS_PER_PACKET){
        packets.push({ t: 'snap', pl: others.slice(start, start + PLAYERS_PER_PACKET) });
    }
    return packets;
};
