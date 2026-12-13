import { readFileSync } from 'node:fs';
import { RelaySettings } from '../modules/relay/contracts/settings';
import { DEFAULT_GAME_PORT } from '@vimp/contracts/wire/messages';
import typia, { IValidation } from 'typia';

const INPUT = '$input';

export const defaultSettings: RelaySettings = {
    name: 'VIMP server',
    desc: '',
    motd: '',
    host: '0.0.0.0',
    port: DEFAULT_GAME_PORT,
    max: 16,
    password: '',
    masters: [],
    publicHost: '',
    resources: 'resources',
    spawn: null,
    world: null,
    need: null,
    pvp: true
};

const validate = typia.createValidateEquals<Partial<RelaySettings>>();

const faultOf = (source: string, { path, expected }: IValidation.IError) =>
    `${source}${path.slice(INPUT.length)} must be ${expected}`;

export const settingsFrom = (raw: string, source: string): RelaySettings => {
    let parsed: unknown;
    try{
        parsed = JSON.parse(raw.replace(/^﻿/, ''));
    }catch{
        throw new Error(`${source} is not JSON`);
    }
    const checked = validate(parsed);
    if(!checked.success) throw new Error(checked.errors.map((error) => faultOf(source, error)).join('; '));

    return { ...defaultSettings, ...checked.data };
};

export const settingsFromFile = (path: string): RelaySettings => settingsFrom(readFileSync(path, 'utf8'), path);
