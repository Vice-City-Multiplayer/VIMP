import Face from '@/shared/components/Face';
import { Profile } from '@sixm/contracts/profile/domain';
import { profileRoutes } from '@sixm/contracts/profile/routes';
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
        <label className='flex h-8 items-center gap-2 rounded-md px-1.5 hover:bg-hover focus-within:bg-hover'>
            <Face name={name || 'Player'} />
            <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                onBlur={save}
                onKeyDown={(event) => { if(event.key === 'Enter') event.currentTarget.blur(); }}
                aria-label='Your name'
                aria-invalid={update.error !== undefined}
                placeholder='Pick a name'
                maxLength={24}
                className={`min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-faint ${update.error === undefined ? 'text-foreground' : 'text-danger'}`}
            />
        </label>
    );
};

const NicknameField = () => {
    const profile = useQuery(profileRoutes.read);
    if(profile.data === null) return null;

    return <NicknameInput key={profile.data.name} profile={profile.data} />;
};

export default NicknameField;
