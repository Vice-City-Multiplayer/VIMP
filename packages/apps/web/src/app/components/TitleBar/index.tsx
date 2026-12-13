import { everyPlace } from '@/app/places';
import ScrollArea from '@/shared/components/ScrollArea';
import { DesktopBridge } from '@/shared/desktop/bridge';
import { LucideIcon, Maximize2, Minus, X } from 'lucide-react';
import { MouseEvent, useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';

interface LightProps{
    label: string;
    color: string;
    icon: LucideIcon;
    isActive: boolean;
    onPress: () => void;
}

const Light = ({ label, color, icon: Icon, isActive, onPress }: LightProps) => (
    <button
        type='button'
        aria-label={label}
        title={label}
        onClick={onPress}
        className='app-no-drag grid size-3 place-items-center rounded-full transition-colors'
        style={{ background: isActive ? color : 'var(--fill)' }}
    >
        <Icon aria-hidden='true' strokeWidth={3} className='size-2 text-black/60 opacity-0 transition-opacity group-hover:opacity-100' />
    </button>
);

const useWindowFocus = () => {
    const [isFocused, setFocused] = useState(document.hasFocus());

    useEffect(() => {
        const focus = () => setFocused(true);
        const blur = () => setFocused(false);
        window.addEventListener('focus', focus);
        window.addEventListener('blur', blur);
        return () => {
            window.removeEventListener('focus', focus);
            window.removeEventListener('blur', blur);
        };
    }, []);

    return isFocused;
};

const Tabs = () => (
    <ScrollArea axis='x' role='tablist' label='SixM' className='app-no-drag isolate flex max-w-[min(100%,24rem)] items-end justify-self-start ps-3.5 pe-2.5'>
        {everyPlace.map((place) => (
            <NavLink
                key={place.to}
                to={place.to}
                end
                title={`G then ${place.key}`}
                className={({ isActive }) => `chrome-tab flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-[12.5px] transition-colors ${isActive ? 'text-foreground' : 'text-muted hover:text-foreground'}`}
            >
                <place.icon className='size-3.5 shrink-0' aria-hidden='true' />
                {place.label}
            </NavLink>
        ))}
    </ScrollArea>
);

interface TitleBarProps{
    bridge: DesktopBridge | null;
    onSlot: (slot: HTMLElement | null) => void;
}

const TitleBar = ({ bridge, onSlot }: TitleBarProps) => {
    const isFocused = useWindowFocus();
    const maximize = (event: MouseEvent) => {
        if(bridge !== null && event.target === event.currentTarget) bridge.toggleMaximize();
    };

    return (
        <header onDoubleClick={maximize} className='app-drag grid h-11 shrink-0 grid-cols-[minmax(0,1fr)_minmax(0,25rem)_minmax(0,1fr)] items-end gap-3.5 bg-strip pe-4'>
            <Tabs />
            <div ref={onSlot} className='flex min-w-0 items-center gap-1 self-center' />
            {bridge === null ? null : (
                <div className='group flex items-center gap-2 self-center justify-self-end'>
                    <Light label='Close' color='#ff5f57' icon={X} isActive={isFocused} onPress={bridge.close} />
                    <Light label='Minimize' color='#febc2e' icon={Minus} isActive={isFocused} onPress={bridge.minimize} />
                    <Light label='Zoom' color='#28c840' icon={Maximize2} isActive={isFocused} onPress={bridge.toggleMaximize} />
                </div>
            )}
        </header>
    );
};

export default TitleBar;
