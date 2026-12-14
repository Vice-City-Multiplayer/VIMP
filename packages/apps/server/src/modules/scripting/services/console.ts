import Scripting from './Scripting';

const HELP = 'resources | start <name> | stop <name> | restart <name> | refresh | tunables [reload] | tunable get <key> | tunable set <key> <json>';

const show = (value: unknown) => JSON.stringify(value);

const tunableCommand = (scripting: Scripting, words: string[], line: string): string[] => {
    const [, sub, key] = words;
    if(sub === 'get' && key !== undefined){
        const value = scripting.tunables.get(key);
        return [value === undefined ? `${key}: not set (scripts use their fallback)` : `${key} = ${show(value)}`];
    }
    if(sub === 'set' && key !== undefined){
        const text = line.trim().replace(/^\S+\s+\S+\s+\S+\s*/, '');
        let value: unknown;
        try{
            value = JSON.parse(text);
        }catch{
            return ['usage: tunable set <key> <json>  (e.g. tunable set economy.killReward 250, strings need quotes)'];
        }
        const result = scripting.tunables.set(key, value);
        return [result.ok ? `${key} = ${show(value)}` : `tunable set refused: ${result.error}`];
    }
    return ['usage: tunable get <key> | tunable set <key> <json>'];
};

export const runConsole = async (scripting: Scripting, line: string): Promise<string[]> => {
    const words = line.trim().split(/\s+/);
    const [command, name] = words;
    if(command === 'tunables'){
        if(name === 'reload'){
            const keys = scripting.tunables.reload();
            return [keys === null ? 'tunables: could not read the file, previous values kept' : `tunables reloaded, ${keys.length} changed`];
        }
        const all = Object.entries(scripting.tunables.values()).sort(([a], [b]) => a.localeCompare(b));
        return all.length === 0 ? [`no tunables (${scripting.tunables.file})`] : all.map(([key, value]) => `${key} = ${show(value)}`);
    }
    if(command === 'tunable') return tunableCommand(scripting, words, line);
    if(command === 'resources' || command === 'list'){
        const status = scripting.status();
        return status.length === 0 ? ['no scripted resources'] : status.map((entry) => `${entry.name}: ${entry.state}${entry.error === null ? '' : ` (${entry.error})`}`);
    }
    if(command === 'refresh'){
        await scripting.refresh();
        return ['refreshed'];
    }
    if(command === 'start' || command === 'stop' || command === 'restart'){
        if(name === undefined) return [`usage: ${command} <name>`];
        const done = command === 'start' ? await scripting.startResource(name) : command === 'stop' ? await scripting.stopResource(name) : await scripting.restartResource(name);
        return [done ? `${command}: ${name} ok` : `${command}: ${name} failed or unknown`];
    }
    return command === 'help' ? [HELP] : [];
};
