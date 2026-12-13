import { gateway } from '@pollium/readable-contracts/gateway';
import { Game } from './domain';

export const gameGateway = gateway<GameFrames>('/api/game/live');

export interface GameFrame{
    type: 'game.state';
    data: Game;
}

export type GameFrames = {
    [T in GameFrame['type']]: Extract<GameFrame, { type: T }>['data'];
};
