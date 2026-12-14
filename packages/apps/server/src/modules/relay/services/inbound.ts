import { ClientMessage } from '@vimp/contracts/wire/messages';
import { decodeJson } from '@vimp/udp/codec';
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

export const acceptClientMessage = (message: unknown): ClientMessage | null => {
    if(!isClientMessage(message) || hasControl(textOf(message))) return null;
    return message;
};

export const readClientMessage = (packet: Buffer): ClientMessage | null => acceptClientMessage(decodeJson(packet));
