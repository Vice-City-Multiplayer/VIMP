import { Profile } from '@vodka-mp/contracts/profile/domain';
import { profileRoutes } from '@vodka-mp/contracts/profile/routes';
import { Input, Label, TextField } from '@heroui/react';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { useState } from 'react';

interface NicknameInputProps{
    profile: Profile;
}

const NicknameInput = ({ profile }: NicknameInputProps) => {
    const [name, setName] = useState(profile.name);
    const update = useMutation(profileRoutes.update);
    const save = () => {
        if(name.trim() !== profile.name) void update.run({ body: { name } });
    };

    return (
        <TextField value={name} onChange={setName} onBlur={save} isInvalid={update.error !== undefined} className='flex items-center gap-2'>
            <Label className='text-sm text-muted'>Your name</Label>
            <Input placeholder='Player' maxLength={24} className='w-48' />
        </TextField>
    );
};

const NicknameField = () => {
    const profile = useQuery(profileRoutes.read);
    if(profile.data === null) return null;

    return <NicknameInput key={profile.data.name} profile={profile.data} />;
};

export default NicknameField;
