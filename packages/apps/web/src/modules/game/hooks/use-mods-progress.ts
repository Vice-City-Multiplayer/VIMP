import { ModsProgress } from '@vimp/contracts/game/domain';
import { gameGateway } from '@vimp/contracts/game/gateway';
import { useChannel } from '@pollium/readable-react/live/useChannel';
import { useState } from 'react';

export const useModsProgress = (address: string | null): ModsProgress | null => {
    const [progress, setProgress] = useState<ModsProgress | null>(null);
    useChannel(gameGateway, { 'mods.progress': setProgress });

    if(progress === null || progress.address !== address || (progress.file === null && progress.done >= progress.total)) return null;
    return progress;
};
