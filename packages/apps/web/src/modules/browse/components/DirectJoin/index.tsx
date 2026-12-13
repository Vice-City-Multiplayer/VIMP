import { JoinTarget } from '@/modules/browse/hooks/use-join';
import Tool from '@/shared/components/Tool';
import { ArrowRight, Link2 } from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';

const ADDRESS = /^[A-Za-z0-9.-]+(:[0-9]{1,5})?$/;
const GAME_PORT = 7788;

interface DirectJoinProps{
    onJoin: (target: JoinTarget) => void;
}

const DirectJoin = ({ onJoin }: DirectJoinProps) => {
    const [isOpen, setOpen] = useState(false);
    const [address, setAddress] = useState('');
    const root = useRef<HTMLDivElement>(null);
    const trimmed = address.trim();
    const valid = ADDRESS.test(trimmed);

    useEffect(() => {
        if(!isOpen) return;
        const outside = (event: PointerEvent) => {
            if(event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
        };
        window.addEventListener('pointerdown', outside);
        return () => window.removeEventListener('pointerdown', outside);
    }, [isOpen]);

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if(!valid) return;
        const full = trimmed.includes(':') ? trimmed : `${trimmed}:${GAME_PORT}`;
        setOpen(false);
        setAddress('');
        onJoin({ address: full, name: full, locked: false });
    };

    return (
        <div ref={root} className='relative'>
            <Tool icon={Link2} hint='Connect by address' isPressed={isOpen} onPress={() => setOpen(!isOpen)} />
            {isOpen ? (
                <form
                    onSubmit={submit}
                    onKeyDown={(event) => { if(event.key === 'Escape') setOpen(false); }}
                    className='app-no-drag absolute right-0 top-[calc(100%+6px)] z-20 flex h-9 w-64 items-center gap-1 rounded-[10px] bg-raised p-1 shadow-[var(--card-shadow)]'
                >
                    <input
                        autoFocus
                        value={address}
                        onChange={(event) => setAddress(event.target.value)}
                        aria-label='Server address'
                        aria-invalid={trimmed !== '' && !valid}
                        placeholder='IP:port'
                        className={`h-full min-w-0 flex-1 rounded-md bg-fill px-2.5 text-[12.5px] outline-none placeholder:text-faint ${trimmed !== '' && !valid ? 'text-ping-bad' : 'text-foreground'}`}
                    />
                    <button type='submit' disabled={!valid} aria-label='Connect' title='Connect' className='grid size-7 shrink-0 place-items-center rounded-full bg-foreground text-canvas transition-opacity hover:opacity-90 disabled:opacity-30'>
                        <ArrowRight className='size-3.5' aria-hidden='true' />
                    </button>
                </form>
            ) : null}
        </div>
    );
};

export default DirectJoin;
