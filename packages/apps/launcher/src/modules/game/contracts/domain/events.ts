import { Game, ModsProgress } from '@vmp/contracts/game/domain';

export interface GameChangedPayload{
    game: Game;
}

export interface ModsProgressPayload{
    progress: ModsProgress;
}
