import { gameCopy } from '@/shared/copy/domain-copy';
import { browseRoutes } from '@vodka-mp/contracts/browse/routes';
import { gameRoutes } from '@vodka-mp/contracts/game/routes';
import { toast } from '@heroui/react';
import { useMutation } from '@pollium/readable-react/query/useMutation';

export interface JoinTarget{
    address: string;
    name: string;
    locked: boolean;
}

export const useJoin = () => {
    const join = useMutation(gameRoutes.join, { invalidates: [gameRoutes.read, browseRoutes.list] });

    const run = async (target: JoinTarget, password: string | null) => {
        try{
            const joined = await join.run({ body: { address: target.address, password } });
            toast.success(joined.openedVodka
                ? `Opening VODKA. Press Play: you will join ${target.name} once the world loads.`
                : `Joining ${target.name}…`);
        }catch(cause: unknown){
            toast.danger(gameCopy(cause instanceof Error ? cause : null) ?? 'Could not join.');
        }
    };

    return { run, loading: join.loading };
};
