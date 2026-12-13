import { demoPlayers, demoServers, pingTone } from '@/data/demo';
import { CSSProperties } from 'react';

const Lock = () => (
    <svg className='lock' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={2.2}><rect x='4' y='11' width='16' height='10' rx='2' /><path d='M8 11V7a4 4 0 0 1 8 0v4' /></svg>
);

const LIGHTS = ['#ff5f57', '#febc2e', '#28c840'];

const LauncherWindow = () => (
    <div className='window'>
        <div className='tb'>
            <div className='tabs'>
                <div className='tab on'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={1.8} strokeLinecap='round'><circle cx='12' cy='12' r='9' /><path d='M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z' /></svg><span>Servers</span></div>
                <div className='tab'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={1.8} strokeLinecap='round'><rect x='4' y='4' width='16' height='6.5' rx='2' /><rect x='4' y='13.5' width='16' height='6.5' rx='2' /></svg><span>Host a server</span></div>
                <div className='tab'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={1.8} strokeLinecap='round'><path d='M4 7h10M18 7h2M4 17h4M12 17h8' /><circle cx='16' cy='7' r='2' /><circle cx='10' cy='17' r='2' /></svg><span>Settings</span></div>
            </div>
            <div className='find'>
                <div className='search'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={2.4}><circle cx='11' cy='11' r='7' /><path d='m20 20-3.5-3.5' /></svg>Search servers</div>
                <span className='pop'>All <svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={2.6}><path d='m7 10 5-5 5 5M7 14l5 5 5-5' /></svg></span>
                <span className='ic'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={2}><path d='M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5' /></svg></span>
            </div>
            <div className='lights'>
                {LIGHTS.map((color) => <i key={color} style={{ '--l': color } as CSSProperties} />)}
            </div>
        </div>
        <div className='body'>
            <div className='list'>
                <div className='grid head'><span>Server</span><span className='r'>Players</span><span className='r'>Ping</span></div>
                <div className='rows'>
                    {demoServers.map((server) => (
                        <div key={server.name} className={`grid row ${server.selected ? 'sel' : ''} ${server.pingMs === null ? 'off' : ''}`}>
                            <span className='nm'><b>{server.name}</b>{server.locked ? <Lock /> : null}<span>{server.desc}</span></span>
                            <span className='r num'>{server.players}</span>
                            <span className={`r num ${pingTone(server.pingMs)}`}>{server.pingMs === null ? '–' : `${server.pingMs} ms`}</span>
                        </div>
                    ))}
                </div>
            </div>
            <div className='card'>
                <h3>Leonida Roleplay</h3>
                <p>Whitelisted RP, apply on Discord</p>
                <div className='facts-row'>
                    <span><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={1.9} strokeLinecap='round'><circle cx='9' cy='8' r='3.5' /><path d='M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.2a6.5 6.5 0 0 1 3 5.8' /></svg>61 of 64</span>
                    <span className='good'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={2.4} strokeLinecap='round'><path d='M5 19v-3M10 19v-7M15 19V9M20 19V5' /></svg>188 ms</span>
                    <span><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={2}><rect x='5' y='11' width='14' height='9' rx='2' /><path d='M8.5 11V8a3.5 3.5 0 0 1 7 0v3' /></svg>Password</span>
                </div>
                <div className='acts'>
                    <span className='join'>Join</span>
                    <span className='round'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={2} strokeLinejoin='round'><path d='m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z' /></svg></span>
                    <span className='round'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={2}><rect x='9' y='9' width='11' height='11' rx='2.5' /><path d='M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15' /></svg></span>
                </div>
                <h4>Playing now <span>61</span></h4>
                <div className='ppl'>
                    {demoPlayers.map((name, index) => (
                        <div key={name}>
                            <span className='av' style={{ '--a': `oklch(${0.36 + (index % 4) * 0.05} 0 0)` } as CSSProperties}>{name.charAt(0).toUpperCase()}</span>
                            {name}
                        </div>
                    ))}
                </div>
            </div>
        </div>
        <div className='status'>
            <span>Connected to Vice Beach Freeroam · 14 players · <span className='good'>42 ms</span></span>
            <span>Leave</span>
        </div>
    </div>
);

export default LauncherWindow;
