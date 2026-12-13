import { useJoin } from '@/modules/browse/hooks/use-join';
import { hostingCopy } from '@/shared/copy/domain-copy';
import { Hosting } from '@vodka-mp/contracts/hosting/domain';
import { hostingRoutes } from '@vodka-mp/contracts/hosting/routes';
import { Button, FieldError, Input, Label, NumberFieldGroup, NumberFieldInput, NumberFieldRoot, SwitchContent, SwitchControl, SwitchRoot, SwitchThumb, TextField } from '@heroui/react';
import { useForm } from '@pollium/readable-react/forms/useForm';
import { useMutation } from '@pollium/readable-react/query/useMutation';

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

    return (
        <form onSubmit={form.handleSubmit} className='grid grid-cols-2 gap-4 rounded-xl border border-border bg-surface p-4'>
            <TextField {...name} isDisabled={locked}>
                <Label>Name</Label>
                <Input maxLength={48} />
                <FieldError>{name.errorMessage}</FieldError>
            </TextField>
            <TextField {...desc} isDisabled={locked}>
                <Label>Description</Label>
                <Input maxLength={200} />
                <FieldError>{desc.errorMessage}</FieldError>
            </TextField>
            <NumberFieldRoot {...port} minValue={1024} maxValue={65535} formatOptions={{ useGrouping: false }} isDisabled={locked}>
                <Label>UDP port</Label>
                <NumberFieldGroup><NumberFieldInput /></NumberFieldGroup>
                <FieldError>{port.errorMessage}</FieldError>
            </NumberFieldRoot>
            <NumberFieldRoot {...max} minValue={2} maxValue={32} isDisabled={locked}>
                <Label>Max players</Label>
                <NumberFieldGroup><NumberFieldInput /></NumberFieldGroup>
                <FieldError>{max.errorMessage}</FieldError>
            </NumberFieldRoot>
            <TextField {...password} type='password' isDisabled={locked}>
                <Label>Password (optional)</Label>
                <Input maxLength={64} />
                <FieldError>{password.errorMessage}</FieldError>
            </TextField>
            <SwitchRoot name={announce.name} isSelected={announce.value} onChange={announce.onChange} isDisabled={locked} className='self-end'>
                <SwitchContent>
                    <SwitchControl><SwitchThumb /></SwitchControl>
                    Announce to my master lists
                </SwitchContent>
            </SwitchRoot>
            {form.submitError !== null && <p role='alert' className='col-span-2 text-sm text-danger'>{form.submitError}</p>}
            <div className='col-span-2 flex gap-2'>
                {locked
                    ? (
                        <>
                            <Button onPress={() => { void join.run({ address: `${LOCALHOST}:${hosting.settings.port}`, name: hosting.settings.name, locked: false }, hosting.settings.password || null); }}>
                                Join my server
                            </Button>
                            <Button variant='ghost' isDisabled={stop.loading} onPress={() => { void stop.run(); }}>Stop</Button>
                        </>
                    )
                    : <Button type='submit' isDisabled={form.submitting}>Start server</Button>}
            </div>
        </form>
    );
};

export default HostForm;
