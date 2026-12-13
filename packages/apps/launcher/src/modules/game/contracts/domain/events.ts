import { Game, ModsProgress } from '@sixm/contracts/game/domain';

export interface GameChangedPayload{
    game: Game;
}

export interface ModsProgressPayload{
    progress: ModsProgress;
}
