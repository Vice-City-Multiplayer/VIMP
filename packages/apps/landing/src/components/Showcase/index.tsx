import LauncherWindow from '@/components/LauncherWindow';
import Taskbar from '@/components/Taskbar';
import { CSSProperties } from 'react';

const PETALS: [number, number][] = [[-88, 0.82], [-58, 0.95], [-28, 1.06], [2, 1.12], [32, 1.04], [62, 0.92], [92, 0.8], [150, 0.7], [-150, 0.7]];

const Showcase = () => (
    <section className='stage' aria-label='The SixM launcher on a desktop'>
        <div className='desktop' aria-hidden='true'>
            <div className='bloom'>
                {PETALS.map(([angle, scale]) => <i key={angle} className='petal' style={{ '--r': `${angle}deg`, '--s': scale } as CSSProperties} />)}
            </div>
            <LauncherWindow />
            <Taskbar />
        </div>
    </section>
);

export default Showcase;
