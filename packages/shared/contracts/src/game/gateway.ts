import { gateway } from '@pollium/readable-contracts/gateway';
import { Game, ModsProgress } from './domain';

export const gameGateway = gateway<GameFrames>('/api/game/live');

export interface GameStateFrame{
    type: 'game.state';
    data: Game;
}

export interface ModsProgressFrame{
    type: 'mods.progress';
    data: ModsProgress;
}

export type GameFrame = GameStateFrame | ModsProgressFrame;

export type GameFrames = {
    [T in GameFrame['type']]: Extract<GameFrame, { type: T }>['data'];
};
