import { JoinTarget } from '@/modules/browse/hooks/use-join';
import { ArrowRight } from 'lucide-react';
import { FormEvent, useState } from 'react';

const ADDRESS = /^[A-Za-z0-9.-]+(:[0-9]{1,5})?$/;
const GAME_PORT = 7788;

interface DirectJoinProps{
    onJoin: (target: JoinTarget) => void;
}

const DirectJoin = ({ onJoin }: DirectJoinProps) => {
    const [address, setAddress] = useState('');
    const trimmed = address.trim();
    const valid = ADDRESS.test(trimmed);
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if(!valid) return;
        const full = trimmed.includes(':') ? trimmed : `${trimmed}:${GAME_PORT}`;
        onJoin({ address: full, name: full, locked: false });
    };

    return (
        <form onSubmit={submit} className={`flex h-7 items-center rounded-md border ${trimmed !== '' && !valid ? 'border-danger/60' : 'border-line'} focus-within:border-foreground/25`}>
            <input
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                aria-label='Server address'
                placeholder='Connect to IP:port'
                className='w-44 min-w-0 bg-transparent px-2 font-mono text-[12px] text-foreground outline-none placeholder:font-sans placeholder:text-faint'
            />
            <button type='submit' disabled={!valid} aria-label='Connect' title='Connect' className='grid h-full w-7 place-items-center border-s border-line text-muted transition-colors hover:text-foreground disabled:opacity-40'>
                <ArrowRight className='size-3.5' aria-hidden='true' />
            </button>
        </form>
    );
};

export default DirectJoin;
