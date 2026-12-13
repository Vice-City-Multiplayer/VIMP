export interface DemoServer{
    name: string;
    desc: string;
    players: string;
    pingMs: number | null;
    locked?: boolean;
    selected?: boolean;
}

export const demoServers: DemoServer[] = [
    { name: 'Vice Beach Freeroam', desc: 'Open world, no rules, daily events', players: '14/32', pingMs: 42 },
    { name: 'Leonida Roleplay', desc: 'Whitelisted RP, apply on Discord', players: '61/64', pingMs: 188, locked: true, selected: true },
    { name: 'Grassrivers Racing', desc: 'Street races every 10 minutes', players: '24/24', pingMs: 296 },
    { name: 'Port Gellhorn Heists', desc: 'Crew heists, 4 to 8 players', players: '6/16', pingMs: 344 },
    { name: 'Brasil Vice', desc: 'Servidor brasileiro, PT-BR', players: '29/48', pingMs: 457 },
    { name: 'Mount Kalaga Survival', desc: 'Hardcore, permadeath', players: '11/40', pingMs: 503 },
    { name: 'Ambrosia Drift', desc: 'Drift maps and tuned cars', players: '3/20', pingMs: 612, locked: true },
    { name: 'Kelly County Stunts', desc: 'Not answering', players: '–', pingMs: null },
    { name: 'Sunset Coast Cruising', desc: 'Chill cruising, no PvP', players: '8/32', pingMs: 121 },
    { name: 'Hamlet Gang Wars', desc: 'Turf wars every hour', players: '19/32', pingMs: 233 }
];

export const demoPlayers = ['ElPatron_99', 'VaderTTV', 'mxrissa', 'Kenji_VC', 'chino.gomez'];

const GOOD_PING_MS = 300;
const FAIR_PING_MS = 500;

export const pingTone = (ms: number | null) => {
    if(ms === null) return '';
    if(ms <= GOOD_PING_MS) return 'good';
    return ms < FAIR_PING_MS ? 'fair' : 'bad';
};
