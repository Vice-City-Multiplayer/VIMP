import Tool from '@/shared/components/Tool';
import { FieldError, Input, Label, ModalBackdrop, ModalBody, ModalContainer, ModalDialog, ModalFooter, ModalHeader, ModalHeading, TextField } from '@heroui/react';
import { FormEvent, useState } from 'react';

interface PasswordDialogProps{
    serverName: string;
    onJoin: (password: string) => void;
    onCancel: () => void;
}

const PasswordDialog = ({ serverName, onJoin, onCancel }: PasswordDialogProps) => {
    const [password, setPassword] = useState('');
    const submit = (event: FormEvent) => {
        event.preventDefault();
        onJoin(password);
    };

    return (
        <ModalBackdrop isOpen onOpenChange={(open) => { if(!open) onCancel(); }}>
            <ModalContainer size='sm'>
                <ModalDialog className='rounded-lg border border-line bg-raised shadow-xl'>
                    <form onSubmit={submit}>
                        <ModalHeader>
                            <ModalHeading className='text-[14px] font-medium'>{serverName} needs a password</ModalHeading>
                        </ModalHeader>
                        <ModalBody>
                            <TextField type='password' value={password} onChange={setPassword} autoFocus isRequired>
                                <Label>Password</Label>
                                <Input />
                                <FieldError />
                            </TextField>
                        </ModalBody>
                        <ModalFooter>
                            <Tool label='Cancel' onPress={onCancel} />
                            <Tool label='Join' tone='solid' type='submit' />
                        </ModalFooter>
                    </form>
                </ModalDialog>
            </ModalContainer>
        </ModalBackdrop>
    );
};

export default PasswordDialog;
