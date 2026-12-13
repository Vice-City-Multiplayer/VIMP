import { ClientMessage, InfoMessage, MAX_PACKET_BYTES, ServerMessage } from '@vodka-mp/contracts/wire/messages';
import typia from 'typia';

const validateInfo = typia.createValidateEquals<InfoMessage>();

export const encode = (message: ClientMessage | ServerMessage): Buffer => Buffer.from(JSON.stringify(message), 'utf8');

export const decodeJson = (packet: Buffer): unknown => {
    if(packet.length > MAX_PACKET_BYTES) return undefined;
    try{
        return JSON.parse(packet.toString('utf8'));
    }catch{
        return undefined;
    }
};

export const decodeInfo = (packet: Buffer): InfoMessage | null => {
    const parsed = validateInfo(decodeJson(packet));
    return parsed.success ? parsed.data : null;
};
