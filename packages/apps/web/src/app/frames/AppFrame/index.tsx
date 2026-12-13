import GameStatus from '@/modules/game/components/GameStatus';
import NicknameField from '@/modules/profile/components/NicknameField';
import { NavLink, Outlet } from 'react-router-dom';

const TABS = [
    { to: '/', label: 'Internet' },
    { to: '/lan', label: 'Local network' },
    { to: '/saved', label: 'Saved' },
    { to: '/host', label: 'Host a server' },
    { to: '/settings', label: 'Settings' }
];

const tabClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-2 text-sm transition-colors ${isActive ? 'bg-surface text-foreground shadow-[inset_3px_0_0_var(--ember)]' : 'text-muted hover:bg-surface hover:text-foreground'}`;

const AppFrame = () => (
    <div className='flex h-dvh flex-col bg-canvas text-foreground'>
        <header className='flex items-center gap-6 border-b border-border px-5 py-3'>
            <div className='flex items-center gap-3'>
                <span aria-hidden='true' className='grid size-9 place-items-center rounded-lg bg-ember text-lg font-extrabold text-white'>V</span>
                <div>
                    <p className='text-base font-extrabold tracking-wide'>VODKA<span className='text-ember'>-MP</span></p>
                    <p className='text-xs text-muted'>multiplayer for VODKA</p>
                </div>
            </div>
            <NicknameField />
            <div className='ml-auto'>
                <GameStatus />
            </div>
        </header>
        <div className='flex min-h-0 flex-1'>
            <nav aria-label='Sections' className='flex w-48 shrink-0 flex-col gap-1 border-r border-border p-3'>
                {TABS.map((tab) => <NavLink key={tab.to} to={tab.to} end className={tabClass}>{tab.label}</NavLink>)}
            </nav>
            <main className='min-w-0 flex-1 overflow-auto p-5'>
                <Outlet />
            </main>
        </div>
    </div>
);

export default AppFrame;
