import BaseGateway, { Channel, OnConnect, OnDisconnect, Socket } from '@pollium/readable/gateway/Gateway';
import { eventBus } from '@pollium/readable/events/EventBus';
import { Game } from '@vodka-mp/contracts/game/domain';
import { GameFrame, gameGateway } from '@vodka-mp/contracts/game/gateway';
import type { WebSocket } from '@fastify/websocket';
import { gameWatch } from '../services/GameWatch';
import { desktop } from '@/shared/desktop';

const gameFrame = (game: Game): GameFrame => ({
    type: 'game.state',
    data: game
});

@Channel(gameGateway.channel)
export default class GameGateway extends BaseGateway{
    constructor(){
        super();

        eventBus.on('game.changed', ({ game }) => {
            this.connections.broadcast(gameFrame(game));
        });
    }

    @OnConnect()
    async connected(@Socket() socket: WebSocket){
        gameWatch.watch();
        desktop.windowOpened();
        this.connections.sendTo(socket, gameFrame(await gameWatch.refresh()));
    }

    @OnDisconnect()
    disconnected(){
        gameWatch.unwatch();
        desktop.windowClosed();
    }
}
