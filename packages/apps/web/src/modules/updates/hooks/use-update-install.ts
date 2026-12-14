import { desktopBridge } from '@/shared/desktop/bridge';
import { updateCopy } from '@/shared/copy/domain-copy';
import { InstallPhase, UpdateInstall } from '@vimp/contracts/updates/domain';
import { updateGateway } from '@vimp/contracts/updates/gateway';
import { updateRoutes } from '@vimp/contracts/updates/routes';
import { toast } from '@heroui/react';
import { useChannel } from '@pollium/readable-react/live/useChannel';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { useEffect, useState } from 'react';

export const useUpdateInstall = () => {
    const [install, setInstall] = useState<UpdateInstall | null>(null);
    const start = useMutation(updateRoutes.install);
    useChannel(updateGateway, { 'update.install': setInstall });

    const phase = install?.phase ?? InstallPhase.Idle;

    useEffect(() => {
        if(phase === InstallPhase.Installing) desktopBridge?.quit();
    }, [phase]);

    const run = async () => {
        try{
            setInstall(await start.run());
        }catch(cause: unknown){
            toast.danger(updateCopy(cause instanceof Error ? cause : null) ?? 'Could not start the update.');
        }
    };

    return { install, phase, run, starting: start.loading };
};
