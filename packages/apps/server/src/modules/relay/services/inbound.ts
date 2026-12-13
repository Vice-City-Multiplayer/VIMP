import { ClientMessage } from '@vodka-mp/contracts/wire/messages';
import { decodeJson } from '@vodka-mp/udp/codec';
import typia from 'typia';

const isClientMessage = typia.createIs<ClientMessage>();

export const readClientMessage = (packet: Buffer): ClientMessage | null => {
    const message = decodeJson(packet);
    return isClientMessage(message) ? message : null;
};
