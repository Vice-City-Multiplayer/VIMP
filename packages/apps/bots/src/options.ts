import { DEFAULT_GAME_PORT, Vector } from '@vimp/contracts/wire/messages';
import { parseArgs } from 'node:util';

export const MODES = ['walk', 'run', 'sprint', 'drive', 'follow', 'idle', 'chat', 'churn', 'chaos', 'fight', 'pose', 'replay'] as const;

export type Mode = typeof MODES[number];

export const MAX_BOTS = 2000;

export interface Options{
    host: string;
    port: number;
    count: number;
    mode: Mode;
    name: string;
    password?: string;
    at?: Vector;
    near?: string;
    radius: number;
    vehicle?: string;
    ped: string;
    seconds?: number;
    replay?: string;
    record?: string;
    binary?: boolean;
}

export const USAGE = `Usage: bots --server host[:port] [--count 5] [--mode walk|run|sprint|drive|follow|idle|chat|churn|chaos|fight|pose]
            [--near <player>] [--at=x,y,z] [--radius 12] [--vehicle <model hex>] [--ped <model hex>]
            [--name Bot] [--password <pw>] [--seconds <run time>] [--binary]
       bots --server host[:port] --record trace.json [--near <player>] [--seconds <length>]
       bots --server host[:port] --replay trace.json [--count 5]`;

const vectorOf = (text: string): Vector => {
    const parts = text.split(',').map((part) => Number(part.trim()));
    if(parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) throw new Error(`--at needs x,y,z, got ${text}`);
    return [parts[0], parts[1], parts[2]];
};

const hostAndPort = (server: string): [string, number] => {
    const match = /^(.+?)(?::(\d+))?$/.exec(server.trim());
    if(!match) throw new Error(`bad --server ${server}`);
    return [match[1], match[2] ? Number(match[2]) : DEFAULT_GAME_PORT];
};

const hexOf = (flag: string, value: string) => {
    if(!/^[0-9a-fA-F]{1,16}$/.test(value)) throw new Error(`${flag} needs a model hash in hex, got ${value}`);
    return value.toLowerCase();
};

export const optionsFrom = (argv: string[]): Options => {
    const { values } = parseArgs({
        args: argv,
        options: {
            server: { type: 'string', default: '127.0.0.1' },
            count: { type: 'string', default: '5' },
            mode: { type: 'string', default: 'walk' },
            name: { type: 'string', default: 'Bot' },
            password: { type: 'string' },
            at: { type: 'string' },
            near: { type: 'string' },
            radius: { type: 'string', default: '12' },
            vehicle: { type: 'string' },
            ped: { type: 'string', default: '0' },
            seconds: { type: 'string' },
            replay: { type: 'string' },
            record: { type: 'string' },
            binary: { type: 'boolean', default: false }
        },
        strict: true
    });
    const mode = (values.replay === undefined ? values.mode : 'replay') as Mode;
    if(!MODES.includes(mode)) throw new Error(`--mode must be one of ${MODES.join(', ')}`);
    const count = Number(values.count);
    if(!Number.isInteger(count) || count < 1 || count > MAX_BOTS) throw new Error(`--count must be 1 to ${MAX_BOTS}`);
    const radius = Number(values.radius);
    if(!Number.isFinite(radius) || radius < 0 || radius > 500) throw new Error('--radius must be 0 to 500');
    const seconds = values.seconds === undefined ? undefined : Number(values.seconds);
    if(seconds !== undefined && !(seconds > 0)) throw new Error('--seconds must be positive');
    if(!/^[A-Za-z0-9_-]{1,18}$/.test(values.name)) throw new Error('--name must be 1 to 18 letters, digits, _ or -');
    const [host, port] = hostAndPort(values.server);
    return {
        host, port, count, mode, radius, seconds,
        replay: values.replay,
        record: values.record,
        name: values.name,
        binary: values.binary,
        password: values.password,
        at: values.at === undefined ? undefined : vectorOf(values.at),
        near: values.near,
        vehicle: values.vehicle === undefined ? undefined : hexOf('--vehicle', values.vehicle),
        ped: hexOf('--ped', values.ped)
    };
};
