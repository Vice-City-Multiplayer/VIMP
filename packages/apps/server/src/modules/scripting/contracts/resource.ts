export interface ResourceDefinition{
    name: string;
    dir: string;
    version: string;
    description: string;
    author: string;
    server: string[];
    tickRate: number | null;
}

export type DefinitionResult = { ok: true; definition: ResourceDefinition } | { ok: false; error: string };

export type ResourceState = 'starting' | 'running' | 'stopped' | 'failed';

export interface ResourceStatus{
    name: string;
    state: ResourceState;
    error: string | null;
}

export interface ScriptingOptions{
    dataDir: string;
    // the tunables.json file; an empty string turns tunables off
    tunablesFile: string;
    tickRate: number;
    callTimeoutMs: number;
    loadTimeoutMs: number;
    eventTimeoutMs: number;
    watchdogMs: number;
    memoryMb: number;
    opsPerSecond: number;
}

export type ScriptingLog = (line: string) => void;
