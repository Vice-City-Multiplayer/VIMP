import Session from './record';
import Swarm from './Swarm';
import { saveTrace } from './trace';
import { USAGE, optionsFrom } from './options';

const log = (line: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${line}`);

const main = async () => {
    let options;
    try{
        options = optionsFrom(process.argv.slice(2).filter((arg) => arg !== '--'));
    }catch(error){
        console.error(`${(error as Error).message}\n${USAGE}`);
        process.exit(2);
    }
    if(options.record){
        const session = new Session(options, log);
        const finish = () => {
            const trace = session.stop();
            saveTrace(options.record as string, trace);
            log(`saved ${trace.samples.length} samples to ${options.record}`);
            setTimeout(() => process.exit(trace.samples.length > 1 ? 0 : 1), 200);
        };
        process.on('SIGINT', finish);
        process.on('SIGTERM', finish);
        try{
            await session.start();
        }catch(error){
            log((error as Error).message);
            process.exit(1);
        }
        if(options.seconds) setTimeout(finish, options.seconds * 1000);
        return;
    }
    const swarm = new Swarm(options, log);
    const stop = () => {
        swarm.stop();
        log('bots left the server');
        setTimeout(() => process.exit(0), 200);
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    log(`${options.count} ${options.mode} bots to ${options.host}:${options.port}`);
    try{
        await swarm.start();
    }catch(error){
        log((error as Error).message);
        swarm.stop();
        process.exit(1);
    }
    if(options.seconds) setTimeout(stop, options.seconds * 1000);
};

void main();
