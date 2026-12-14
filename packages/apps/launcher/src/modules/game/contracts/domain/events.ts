import { Game, ModsProgress } from '@vimp/contracts/game/domain';

export interface GameChangedPayload{
    game: Game;
}

export interface ModsProgressPayload{
    progress: ModsProgress;
}
