import { FIELD, FieldRow } from '@/shared/components/Field';
import Section from '@/shared/components/Section';
import Tool from '@/shared/components/Tool';
import { Profile } from '@sixm/contracts/profile/domain';
import { profileRoutes } from '@sixm/contracts/profile/routes';
import { FieldError, Input, Label, SwitchControl, SwitchRoot, SwitchThumb, TextArea, TextField, toast } from '@heroui/react';
import { useForm } from '@pollium/readable-react/forms/useForm';
import { useMutation } from '@pollium/readable-react/query/useMutation';

interface SettingsValues{
    vodkaDir: string;
    masters: string;
    nametags: boolean;
}

const linesOf = (text: string) => text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '');

interface SettingsFormProps{
    profile: Profile;
}

const SettingsForm = ({ profile }: SettingsFormProps) => {
    const update = useMutation(profileRoutes.update);
    const form = useForm<SettingsValues, Profile>({
        initial: { vodkaDir: profile.vodkaDir ?? '', masters: profile.masters.join('\n'), nametags: profile.nametags },
        submit: ({ vodkaDir, masters, nametags }) => update.run({ body: { vodkaDir: vodkaDir || null, masters: linesOf(masters), nametags } }),
        onDone: () => { toast.success('Settings saved'); }
    });
    const vodkaDir = form.field('vodkaDir');
    const masters = form.field('masters');
    const nametags = form.field('nametags');

    return (
        <form onSubmit={form.handleSubmit} className='flex flex-col gap-4'>
            <Section title='Game'>
                <FieldRow label='VODKA folder' note='The folder that holds vodka.exe.'>
                    <TextField {...vodkaDir} className={FIELD}>
                        <Label className='sr-only'>VODKA folder</Label>
                        <Input placeholder='%LOCALAPPDATA%\VODKA' className='font-mono' />
                        <FieldError>{vodkaDir.errorMessage}</FieldError>
                    </TextField>
                </FieldRow>
                <FieldRow label='Name tags' note='Show names above other players.'>
                    <SwitchRoot name={nametags.name} isSelected={nametags.value} onChange={nametags.onChange} aria-label='Name tags'>
                        <SwitchControl><SwitchThumb /></SwitchControl>
                    </SwitchRoot>
                </FieldRow>
            </Section>
            <Section title='Master lists' note='Where the Internet list comes from. One URL per line.'>
                <div className='px-4 py-3'>
                    <TextField {...masters} className={FIELD}>
                        <Label className='sr-only'>Master lists</Label>
                        <TextArea rows={3} placeholder='http://my-vps.example.com:7787' className='font-mono' />
                        <FieldError>{masters.errorMessage}</FieldError>
                    </TextField>
                </div>
            </Section>
            {form.submitError === null ? null : <p role='alert' className='text-[12.5px] text-danger'>{form.submitError}</p>}
            <div className='flex justify-end'>
                <Tool label='Save' tone='solid' type='submit' isDisabled={form.submitting} />
            </div>
        </form>
    );
};

export default SettingsForm;
