import { summarize, StatusTone } from '@/modules/game/utils/summary';
import { useLiveGame } from '@/modules/game/hooks/use-live-game';
import Tool from '@/shared/components/Tool';
import { gameRoutes } from '@sixm/contracts/game/routes';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { LogOut } from 'lucide-react';

const DOT: Record<StatusTone, string> = {
    [StatusTone.Good]: 'bg-success',
    [StatusTone.Waiting]: 'bg-warning',
    [StatusTone.Bad]: 'bg-danger',
    [StatusTone.Quiet]: 'border border-faint'
};

const GameStatus = () => {
    const game = useLiveGame();
    const leave = useMutation(gameRoutes.leave);
    if(game.data === null) return null;

    const summary = summarize(game.data);

    return (
        <div role='status' aria-live='polite' className='flex h-7 items-center gap-2 px-2 text-[12.5px] text-muted'>
            <span aria-hidden='true' className={`size-2 shrink-0 rounded-full ${DOT[summary.tone]}`} />
            <span className='min-w-0 flex-1 truncate' title={summary.text}>{summary.text}</span>
            {summary.canLeave ? <Tool icon={LogOut} hint='Leave the server' isDisabled={leave.loading} onPress={() => { void leave.run(); }} /> : null}
        </div>
    );
};

export default GameStatus;
