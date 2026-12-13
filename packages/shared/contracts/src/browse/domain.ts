export const BrowseSource = {
    Internet: 'internet',
    Lan: 'lan',
    Saved: 'saved'
} as const;

export type BrowseSource = typeof BrowseSource[keyof typeof BrowseSource];

export interface BrowseQuery{
    source: BrowseSource;
}

export interface ServerRow{
    address: string;
    online: boolean;
    name: string;
    desc: string;
    players: number | null;
    max: number | null;
    pingMs: number | null;
    version: string | null;
    locked: boolean;
    names: string[];
    mods: number;
    needs: string | null;
    outdated: boolean;
    favorite: boolean;
    joinedAt: string | null;
}

export interface Browse{
    servers: ServerRow[];
    problems: string[];
}
