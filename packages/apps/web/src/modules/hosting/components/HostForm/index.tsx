import { useJoin } from '@/modules/browse/hooks/use-join';
import { FIELD, FieldRow } from '@/shared/components/Field';
import Section from '@/shared/components/Section';
import Tool from '@/shared/components/Tool';
import { hostingCopy } from '@/shared/copy/domain-copy';
import { Hosting } from '@sixm/contracts/hosting/domain';
import { hostingRoutes } from '@sixm/contracts/hosting/routes';
import { FieldError, Input, Label, NumberFieldGroup, NumberFieldInput, NumberFieldRoot, SwitchControl, SwitchRoot, SwitchThumb, TextField } from '@heroui/react';
import { useForm } from '@pollium/readable-react/forms/useForm';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { Play, Square } from 'lucide-react';

const LOCALHOST = '127.0.0.1';

interface HostFormProps{
    hosting: Hosting;
}

const HostForm = ({ hosting }: HostFormProps) => {
    const form = useForm(hostingRoutes.start, { initial: hosting.settings, copy: hostingCopy });
    const stop = useMutation(hostingRoutes.stop);
    const join = useJoin();
    const name = form.field('name');
    const desc = form.field('desc');
    const port = form.field('port');
    const max = form.field('max');
    const password = form.field('password');
    const announce = form.field('announce');
    const locked = hosting.running;
    const joinMine = () => {
        void join.run({ address: `${LOCALHOST}:${hosting.settings.port}`, name: hosting.settings.name, locked: false }, hosting.settings.password || null);
    };

    return (
        <form onSubmit={form.handleSubmit} className='flex flex-col gap-4'>
            <Section title='Server' note={locked ? 'Stop the server to change these.' : 'What players see in the server list.'}>
                <FieldRow label='Name'>
                    <TextField {...name} isDisabled={locked} className={FIELD}>
                        <Label className='sr-only'>Name</Label>
                        <Input maxLength={48} />
                        <FieldError>{name.errorMessage}</FieldError>
                    </TextField>
                </FieldRow>
                <FieldRow label='Description'>
                    <TextField {...desc} isDisabled={locked} className={FIELD}>
                        <Label className='sr-only'>Description</Label>
                        <Input maxLength={200} placeholder='Optional' />
                        <FieldError>{desc.errorMessage}</FieldError>
                    </TextField>
                </FieldRow>
                <FieldRow label='Password' note='Leave empty for a public server.'>
                    <TextField {...password} type='password' isDisabled={locked} className={FIELD}>
                        <Label className='sr-only'>Password</Label>
                        <Input maxLength={64} placeholder='None' />
                        <FieldError>{password.errorMessage}</FieldError>
                    </TextField>
                </FieldRow>
            </Section>
            <Section title='Network'>
                <FieldRow label='UDP port' note='Forward it on your router to play over the internet.'>
                    <NumberFieldRoot {...port} minValue={1024} maxValue={65535} formatOptions={{ useGrouping: false }} isDisabled={locked} className={FIELD}>
                        <Label className='sr-only'>UDP port</Label>
                        <NumberFieldGroup><NumberFieldInput /></NumberFieldGroup>
                        <FieldError>{port.errorMessage}</FieldError>
                    </NumberFieldRoot>
                </FieldRow>
                <FieldRow label='Max players'>
                    <NumberFieldRoot {...max} minValue={2} maxValue={32} isDisabled={locked} className={FIELD}>
                        <Label className='sr-only'>Max players</Label>
                        <NumberFieldGroup><NumberFieldInput /></NumberFieldGroup>
                        <FieldError>{max.errorMessage}</FieldError>
                    </NumberFieldRoot>
                </FieldRow>
                <FieldRow label='Announce' note='List the server on your master lists.'>
                    <SwitchRoot name={announce.name} isSelected={announce.value} onChange={announce.onChange} isDisabled={locked} aria-label='Announce'>
                        <SwitchControl><SwitchThumb /></SwitchControl>
                    </SwitchRoot>
                </FieldRow>
            </Section>
            {form.submitError === null ? null : <p role='alert' className='text-[12.5px] text-ping-bad'>{form.submitError}</p>}
            <div className='flex justify-end gap-1.5'>
                {locked
                    ? (
                        <>
                            <Tool icon={Square} label='Stop' tone='outline' isDisabled={stop.loading} onPress={() => { void stop.run(); }} />
                            <Tool icon={Play} label='Join my server' tone='solid' onPress={joinMine} />
                        </>
                    )
                    : <Tool icon={Play} label='Start server' tone='solid' type='submit' isDisabled={form.submitting} />}
            </div>
        </form>
    );
};

export default HostForm;
