import { JoinTarget } from '@/modules/browse/hooks/use-join';
import { Button, Input, Label, TextField } from '@heroui/react';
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
        <form onSubmit={submit} className='flex items-end gap-2'>
            <TextField value={address} onChange={setAddress} isInvalid={trimmed !== '' && !valid}>
                <Label className='sr-only'>Server address</Label>
                <Input placeholder='IP:port, e.g. 192.168.1.20:7788' className='w-72' />
            </TextField>
            <Button type='submit' variant='secondary' isDisabled={!valid}>Connect</Button>
        </form>
    );
};

export default DirectJoin;
