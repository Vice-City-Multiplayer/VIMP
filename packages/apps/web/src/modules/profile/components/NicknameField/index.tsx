import { FieldRow } from '@/shared/components/Field';
import Section from '@/shared/components/Section';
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
        <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            onBlur={save}
            onKeyDown={(event) => { if(event.key === 'Enter') event.currentTarget.blur(); }}
            aria-label='Nickname'
            aria-invalid={update.error !== undefined}
            placeholder='Pick a name'
            maxLength={24}
            className={`h-7 w-full rounded-md bg-fill px-2.5 text-[12.5px] outline-none placeholder:text-faint focus:bg-pressed ${update.error === undefined ? 'text-foreground' : 'text-ping-bad'}`}
        />
    );
};

const NicknameField = () => {
    const profile = useQuery(profileRoutes.read);
    if(profile.data === null) return null;

    return (
        <Section title='Profile'>
            <FieldRow label='Nickname' note='The name other players see. Saved when you leave the field.'>
                <NicknameInput key={profile.data.name} profile={profile.data} />
            </FieldRow>
        </Section>
    );
};

export default NicknameField;
