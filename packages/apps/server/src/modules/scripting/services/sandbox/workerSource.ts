export const WORKER_SOURCE = String.raw`
const { parentPort, workerData } = require('node:worker_threads');
const vm = require('node:vm');
const { name, files, contextSource, init, callTimeout, loadTimeout } = workerData;
const post = (message) => parentPort.postMessage(message);
const timers = new Map();
let context = null;
let entry = null;
let broken = false;

const fatal = (text) => {
    broken = true;
    for(const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    post({ t: 'fatal', text });
};

const guard = (action, label) => {
    try{
        return action();
    }catch(error){
        if(error && error.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') fatal(label + ' ran longer than the time limit and was stopped');
        else post({ t: 'op', op: { op: 'log', level: 'error', text: String(error && error.stack || error) } });
        return null;
    }
};

const enter = (payload, label) => {
    if(broken) return null;
    context.__in = payload;
    return guard(() => vm.runInContext('__e(__in)', context, { timeout: callTimeout }), label);
};

const native = (raw) => {
    try{
        const op = JSON.parse(raw);
        if(op.op === 'timer'){
            const run = () => {
                if(!op.repeat) timers.delete(op.id);
                enter(JSON.stringify({ k: 'timer', id: op.id }), 'a timer');
            };
            const ms = Math.max(op.repeat ? 10 : 1, Math.min(op.ms, 2147483647));
            const handle = op.repeat ? setInterval(run, ms) : setTimeout(run, ms);
            timers.set(op.id, handle);
        }else if(op.op === 'clear'){
            clearTimeout(timers.get(op.id));
            clearInterval(timers.get(op.id));
            timers.delete(op.id);
        }else{
            post({ t: 'op', op });
        }
    }catch{
    }
};

const load = () => {
    context = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false }, microtaskMode: 'afterEvaluate' });
    const bootstrap = new vm.Script(contextSource, { filename: 'vimp:bootstrap' }).runInContext(context);
    context.__e = bootstrap(native, JSON.stringify(init));
    for(const file of files){
        new vm.Script(file.code, { filename: name + '/' + file.name }).runInContext(context, { timeout: loadTimeout });
    }
};

try{
    load();
}catch(error){
    const timedOut = error && error.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT';
    fatal(timedOut ? 'a script ran longer than the time limit while loading' : 'could not load: ' + String(error && error.stack || error));
}

parentPort.on('message', (message) => {
    if(message.t === 'ping') return post({ t: 'pong' });
    if(message.t === 'in'){
        const result = enter(message.payload, 'an event handler');
        post({ t: 'done', rid: message.rid, result });
    }
});

if(!broken) post({ t: 'ready' });
`;
