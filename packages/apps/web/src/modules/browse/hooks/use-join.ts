import { gameCopy } from '@/shared/copy/domain-copy';
import { browseRoutes } from '@sixm/contracts/browse/routes';
import { gameRoutes } from '@sixm/contracts/game/routes';
import { toast } from '@heroui/react';
import { ApiError } from '@pollium/readable-react/http/ApiError';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { useState } from 'react';

const NEEDS_CONSENT = 'Game::ModsNeedConsent';

export interface JoinTarget{
    address: string;
    name: string;
    locked: boolean;
}

export interface PendingJoin{
    target: JoinTarget;
    password: string | null;
}

export const useJoin = () => {
    const join = useMutation(gameRoutes.join, { invalidates: [gameRoutes.read, browseRoutes.list] });
    const [pending, setPending] = useState<PendingJoin | null>(null);
    const [joining, setJoining] = useState<JoinTarget | null>(null);

    const run = async (target: JoinTarget, password: string | null, acceptMods: string | null = null) => {
        setJoining(target);
        try{
            const joined = await join.run({ body: { address: target.address, password, acceptMods } });
            setPending(null);
            toast.success(joined.openedVodka
                ? `Opening VODKA. Press Play: you will join ${target.name} once the world loads.`
                : `Joining ${target.name}…`);
        }catch(cause: unknown){
            if(cause instanceof ApiError && cause.code === NEEDS_CONSENT){
                setPending({ target, password });
                return;
            }
            setPending(null);
            toast.danger(gameCopy(cause instanceof Error ? cause : null) ?? 'Could not join.');
        }finally{
            setJoining(null);
        }
    };

    const accept = (hash: string) => {
        if(pending !== null) void run(pending.target, pending.password, hash);
    };

    return { run, accept, pending, joining, dismiss: () => setPending(null), loading: join.loading };
};
