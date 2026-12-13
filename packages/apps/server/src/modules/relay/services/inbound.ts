import { ClientMessage } from '@sixm/contracts/wire/messages';
import { decodeJson } from '@sixm/udp/codec';
import typia from 'typia';

const isClientMessage = typia.createIs<ClientMessage>();

const FIRST_PRINTABLE = 0x20;
const DELETE = 0x7f;

const hasControl = (text: string) => [...text].some((char) => char.charCodeAt(0) < FIRST_PRINTABLE || char.charCodeAt(0) === DELETE);

const textOf = (message: ClientMessage) => {
    if(message.t === 'hello') return message.name;
    if(message.t === 'chat') return message.text;
    return '';
};

export const readClientMessage = (packet: Buffer): ClientMessage | null => {
    const message = decodeJson(packet);
    if(!isClientMessage(message) || hasControl(textOf(message))) return null;
    return message;
};
