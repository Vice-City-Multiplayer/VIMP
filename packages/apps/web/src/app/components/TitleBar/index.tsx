import { DesktopBridge } from '@/shared/desktop/bridge';
import { LucideIcon, Maximize2, Minus, X } from 'lucide-react';
import { useEffect, useState } from 'react';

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
        style={{ background: isActive ? color : 'var(--line)' }}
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

const TitleBar = ({ bridge }: { bridge: DesktopBridge }) => {
    const isFocused = useWindowFocus();

    return (
        <div onDoubleClick={bridge.toggleMaximize} className='app-drag flex h-9 shrink-0 items-center px-3.5'>
            <div className='group flex items-center gap-2'>
                <Light label='Close' color='#ff5f57' icon={X} isActive={isFocused} onPress={bridge.close} />
                <Light label='Minimize' color='#febc2e' icon={Minus} isActive={isFocused} onPress={bridge.minimize} />
                <Light label='Zoom' color='#28c840' icon={Maximize2} isActive={isFocused} onPress={bridge.toggleMaximize} />
            </div>
        </div>
    );
};

export default TitleBar;
