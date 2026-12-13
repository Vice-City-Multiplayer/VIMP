import BaseGateway, { Channel, OnConnect, Socket } from '@pollium/readable/gateway/Gateway';
import { eventBus } from '@pollium/readable/events/EventBus';
import { UpdateInstall } from '@sixm/contracts/updates/domain';
import { UpdateFrame, updateGateway } from '@sixm/contracts/updates/gateway';
import type { WebSocket } from '@fastify/websocket';
import { updateInstaller } from '../services/UpdateInstaller';

const installFrame = (install: UpdateInstall): UpdateFrame => ({
    type: 'update.install',
    data: install
});

@Channel(updateGateway.channel)
export default class UpdateGateway extends BaseGateway{
    constructor(){
        super();

        eventBus.on('update.changed', ({ install }) => {
            this.connections.broadcast(installFrame(install));
        });
    }

    @OnConnect()
    connected(@Socket() socket: WebSocket){
        this.connections.sendTo(socket, installFrame(updateInstaller.state));
    }
}
