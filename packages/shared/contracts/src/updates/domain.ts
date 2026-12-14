export const RELEASES_REPOSITORY = 'Vice-City-Multiplayer/VIMP';

export interface Update{
    current: string;
    latest: string | null;
    available: boolean;
    url: string | null;
}

export const InstallPhase = {
    Idle: 'idle',
    Downloading: 'downloading',
    Installing: 'installing',
    Failed: 'failed'
} as const;

export type InstallPhase = typeof InstallPhase[keyof typeof InstallPhase];

export interface UpdateInstall{
    phase: InstallPhase;
    version: string | null;
    received: number;
    total: number;
    message: string | null;
}
