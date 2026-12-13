import { DEFAULT_GAME_PORT } from '@vodka-mp/contracts/wire/messages';

export interface GameAddress{
    host: string;
    port: number;
}

const PORT_SUFFIX = /:(\d{1,5})$/;

export const parseAddress = (raw: string): GameAddress => {
    const text = raw.trim();
    const port = PORT_SUFFIX.exec(text);
    if(!port) return { host: text, port: DEFAULT_GAME_PORT };

    return { host: text.slice(0, port.index), port: Number(port[1]) };
};

export const formatAddress = ({ host, port }: GameAddress): string => `${host}:${port}`;
