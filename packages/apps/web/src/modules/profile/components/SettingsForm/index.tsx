import { Profile } from '@vodka-mp/contracts/profile/domain';
import { profileRoutes } from '@vodka-mp/contracts/profile/routes';
import { Button, FieldError, Input, Label, SwitchContent, SwitchControl, SwitchRoot, SwitchThumb, TextArea, TextField, toast } from '@heroui/react';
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
        <form onSubmit={form.handleSubmit} className='flex flex-col gap-4 rounded-xl border border-border bg-surface p-4'>
            <TextField {...vodkaDir}>
                <Label>VODKA folder (the one with vodka.exe)</Label>
                <Input placeholder='Found on its own in %LOCALAPPDATA%\VODKA' />
                <FieldError>{vodkaDir.errorMessage}</FieldError>
            </TextField>
            <TextField {...masters}>
                <Label>Master lists, one URL per line</Label>
                <TextArea rows={3} placeholder='http://my-vps.example.com:7787' />
                <FieldError>{masters.errorMessage}</FieldError>
            </TextField>
            <SwitchRoot name={nametags.name} isSelected={nametags.value} onChange={nametags.onChange}>
                <SwitchContent>
                    <SwitchControl><SwitchThumb /></SwitchControl>
                    Show names above other players
                </SwitchContent>
            </SwitchRoot>
            {form.submitError !== null && <p role='alert' className='text-sm text-danger'>{form.submitError}</p>}
            <div>
                <Button type='submit' isDisabled={form.submitting}>Save</Button>
            </div>
        </form>
    );
};

export default SettingsForm;
