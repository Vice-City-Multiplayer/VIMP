import ModsDownload from '@/modules/game/components/ModsDownload';
import Tool from '@/shared/components/Tool';
import { formatSize } from '@/shared/format/size';
import { ModsProgress } from '@vimp/contracts/game/domain';
import { gameRoutes } from '@vimp/contracts/game/routes';
import { ModalBackdrop, ModalBody, ModalContainer, ModalDialog, ModalFooter, ModalHeader, ModalHeading, Spinner } from '@heroui/react';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { Package, TriangleAlert } from 'lucide-react';

interface ModsDialogProps{
    address: string;
    serverName: string;
    isJoining: boolean;
    progress: ModsProgress | null;
    onAccept: (hash: string) => void;
    onCancel: () => void;
}

const ModsDialog = ({ address, serverName, isJoining, progress, onAccept, onCancel }: ModsDialogProps) => {
    const mods = useQuery(gameRoutes.mods, { query: { address } });
    const data = mods.data;

    return (
        <ModalBackdrop isOpen onOpenChange={(open) => { if(!open) onCancel(); }}>
            <ModalContainer size='md'>
                <ModalDialog className='rounded-lg border border-line bg-raised shadow-xl'>
                    <ModalHeader>
                        <ModalHeading className='text-[14px] font-medium'>{serverName} installs mods</ModalHeading>
                    </ModalHeader>
                    <ModalBody className='flex flex-col gap-3'>
                        {data === null ? <Spinner size='sm' /> : (
                            <>
                                <ul className='overflow-hidden rounded-md border border-line'>
                                    {data.mods.map((mod) => (
                                        <li key={mod.name} className='flex h-9 items-center gap-2.5 border-b border-line px-3 text-[13px] last:border-b-0'>
                                            <Package className='size-3.5 shrink-0 text-muted' aria-hidden='true' />
                                            <span className='truncate'>{mod.name}</span>
                                            <span className='text-faint'>{mod.version}</span>
                                            <span className='ms-auto text-[12px] tabular-nums text-muted'>{formatSize(mod.size)}</span>
                                        </li>
                                    ))}
                                </ul>
                                {progress === null ? null : <ModsDownload progress={progress} />}
                                <p className='flex gap-2 text-[12.5px] text-ping-fair'>
                                    <TriangleAlert className='mt-0.5 size-3.5 shrink-0' aria-hidden='true' />
                                    These are native mods: they run with full access to your PC. Only accept them from servers you trust.
                                </p>
                                <p className='text-[12.5px] text-muted'>
                                    Your own mods are set aside while you play here and come back when the game closes. Downloads stay cached.
                                </p>
                            </>
                        )}
                    </ModalBody>
                    <ModalFooter>
                        <Tool label='Cancel' onPress={onCancel} />
                        <Tool
                            label={isJoining ? 'Installing…' : data === null ? 'Install and join' : `Install ${formatSize(data.size)} and join`}
                            tone='solid'
                            isDisabled={data === null || data.hash === null || isJoining}
                            onPress={() => { if(data?.hash) onAccept(data.hash); }}
                        />
                    </ModalFooter>
                </ModalDialog>
            </ModalContainer>
        </ModalBackdrop>
    );
};

export default ModsDialog;
