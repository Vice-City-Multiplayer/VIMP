import { Game, LinkState } from '@sixm/contracts/game/domain';

export const StatusTone = {
    Good: 'good',
    Waiting: 'waiting',
    Bad: 'bad',
    Quiet: 'quiet'
} as const;

export type StatusTone = typeof StatusTone[keyof typeof StatusTone];

export interface GameSummary{
    text: string;
    tone: StatusTone;
    canLeave: boolean;
    pingMs?: number | null;
}

const linkSummary = (game: Game): GameSummary => {
    const link = game.link;
    if(link === null || !link.inWorld) return { text: 'In game, loading the world…', tone: StatusTone.Waiting, canLeave: game.target !== null };
    switch(link.state){
        case LinkState.Connected:
            return {
                text: `Connected to ${link.serverName ?? link.server} · ${link.players} players${link.canSpawn ? '' : ' · unsupported game build'}`,
                tone: link.canSpawn ? StatusTone.Good : StatusTone.Waiting,
                canLeave: true,
                pingMs: link.pingMs ?? null
            };
        case LinkState.Connecting:
            return { text: `Connecting to ${link.server}…`, tone: StatusTone.Waiting, canLeave: true };
        case LinkState.Lost:
            return { text: `${link.message ?? 'No answer'} (${link.server})`, tone: StatusTone.Bad, canLeave: true };
        case LinkState.Denied:
            return { text: `Refused: ${link.message ?? ''}`, tone: StatusTone.Bad, canLeave: true };
        case LinkState.Idle:
            return { text: 'In game · no server', tone: StatusTone.Quiet, canLeave: false };
    }
};

export const summarize = (game: Game): GameSummary => {
    if(game.vodkaDir === null) return { text: 'VODKA not found', tone: StatusTone.Bad, canLeave: false };
    if(!game.running){
        return game.target === null
            ? { text: 'Game closed', tone: StatusTone.Quiet, canLeave: false }
            : { text: `Game closed · will join ${game.target}`, tone: StatusTone.Waiting, canLeave: true };
    }
    return linkSummary(game);
};
