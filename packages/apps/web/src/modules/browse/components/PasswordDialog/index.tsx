import { Button, FieldError, Input, Label, ModalBackdrop, ModalBody, ModalContainer, ModalDialog, ModalFooter, ModalHeader, ModalHeading, TextField } from '@heroui/react';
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
                <ModalDialog>
                    <form onSubmit={submit}>
                        <ModalHeader>
                            <ModalHeading>{serverName} needs a password</ModalHeading>
                        </ModalHeader>
                        <ModalBody>
                            <TextField type='password' value={password} onChange={setPassword} autoFocus isRequired>
                                <Label>Password</Label>
                                <Input />
                                <FieldError />
                            </TextField>
                        </ModalBody>
                        <ModalFooter>
                            <Button variant='ghost' onPress={onCancel}>Cancel</Button>
                            <Button type='submit'>Join</Button>
                        </ModalFooter>
                    </form>
                </ModalDialog>
            </ModalContainer>
        </ModalBackdrop>
    );
};

export default PasswordDialog;
