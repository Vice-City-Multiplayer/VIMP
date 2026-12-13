import Scripting from './Scripting';

const HELP = 'resources | start <name> | stop <name> | restart <name> | refresh';

export const runConsole = async (scripting: Scripting, line: string): Promise<string[]> => {
    const [command, name] = line.trim().split(/\s+/);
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
