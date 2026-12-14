import { useClock } from '@/hooks/use-clock';

const Taskbar = () => {
    const clock = useClock();

    return (
        <div className='taskbar'>
            <div className='widget'>
                <svg viewBox='0 0 32 32'><circle cx='13' cy='13' r='6' fill='#ffb900' /><path d='M11 25h12a5 5 0 0 0 0-10 7 7 0 0 0-13.4 2.2A4 4 0 0 0 11 25z' fill='#fff' stroke='#c8d3e3' strokeWidth={1} /></svg>
                <div><b>18°C</b><span>Mostly sunny</span></div>
            </div>
            <div className='tb-apps'>
                <span className='tbi' title='Start'>
                    <svg viewBox='0 0 24 24'>
                        <defs><linearGradient id='start-tile' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stopColor='#3ccbf4' /><stop offset='1' stopColor='#0063b8' /></linearGradient></defs>
                        <rect x='2' y='2' width='9.5' height='9.5' rx='1.2' fill='url(#start-tile)' />
                        <rect x='12.5' y='2' width='9.5' height='9.5' rx='1.2' fill='url(#start-tile)' />
                        <rect x='2' y='12.5' width='9.5' height='9.5' rx='1.2' fill='url(#start-tile)' />
                        <rect x='12.5' y='12.5' width='9.5' height='9.5' rx='1.2' fill='url(#start-tile)' />
                    </svg>
                </span>
                <span className='wsearch'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={2}><circle cx='10.5' cy='10.5' r='6.5' /><path d='m20 20-4.8-4.8' /></svg>Search</span>
                <span className='tbi opt' title='Task view'><svg viewBox='0 0 24 24' fill='none'><rect x='3' y='5' width='12' height='11' rx='2' fill='#fff' stroke='#333' strokeWidth={1.4} /><rect x='9' y='9' width='12' height='11' rx='2' fill='#cfe0f6' stroke='#333' strokeWidth={1.4} /></svg></span>
                <span className='tbi run' title='Files'><svg viewBox='0 0 24 24'><path d='M2.5 6.5A2 2 0 0 1 4.5 4.5h4.6l2 2h8.4a2 2 0 0 1 2 2v1H2.5z' fill='#e6a21c' /><rect x='2.5' y='8.5' width='19' height='11' rx='2' fill='#ffc83d' /><rect x='2.5' y='8.5' width='19' height='2.5' fill='#ffd96a' /></svg></span>
                <span className='tbi run opt' title='Browser'><svg viewBox='0 0 24 24'><circle cx='12' cy='12' r='9.5' fill='#1f8bd8' /><path d='M2.5 12h19M12 2.5c2.8 2.7 4 6 4 9.5s-1.2 6.8-4 9.5c-2.8-2.7-4-6-4-9.5s1.2-6.8 4-9.5z' fill='none' stroke='#bfe3ff' strokeWidth={1.3} /></svg></span>
                <span className='tbi opt' title='Store'><svg viewBox='0 0 24 24'><path d='M5 8h14l-1 12.5H6z' fill='#2b7de0' /><path d='M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8' fill='none' stroke='#1a4f9a' strokeWidth={1.6} /><path d='M9.5 12.5a2.5 2.5 0 0 0 5 0' fill='none' stroke='#fff' strokeWidth={1.5} strokeLinecap='round' /></svg></span>
                <span className='tbi run focus' title='VIMP'><span className='vimp-ic'>S</span></span>
                <span className='tbi opt' title='Terminal'><svg viewBox='0 0 24 24'><rect x='2.5' y='4' width='19' height='16' rx='2.5' fill='#2b2b2b' /><path d='m6.5 9 3 3-3 3' fill='none' stroke='#fff' strokeWidth={1.6} strokeLinecap='round' strokeLinejoin='round' /><path d='M11.5 15.5h5' stroke='#fff' strokeWidth={1.6} strokeLinecap='round' /></svg></span>
            </div>
            <div className='tray'>
                <span className='chev'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={2} strokeLinecap='round' strokeLinejoin='round'><path d='m6 15 6-6 6 6' /></svg></span>
                <span className='qs'>
                    <svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={1.8} strokeLinecap='round'><path d='M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0' /><circle cx='12' cy='19.5' r='1' fill='currentColor' /></svg>
                    <svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={1.8} strokeLinejoin='round' strokeLinecap='round'><path d='M4 9.5h3.5L12 5.5v13l-4.5-4H4z' /><path d='M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11' /></svg>
                    <svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={1.6}><rect x='2.5' y='7.5' width='17' height='9' rx='2' /><rect x='4.5' y='9.5' width='10' height='5' rx='1' fill='currentColor' stroke='none' /><path d='M21.5 10.5v3' strokeLinecap='round' /></svg>
                </span>
                <span className='clock'><span>{clock.time}</span><span>{clock.date}</span></span>
                <span className='bell'><svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={1.8} strokeLinejoin='round'><path d='M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z' /><path d='M10 20.5a2 2 0 0 0 4 0' /></svg></span>
            </div>
        </div>
    );
};

export default Taskbar;
