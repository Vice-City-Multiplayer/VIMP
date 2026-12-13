import { summarize, StatusTone } from '@/modules/game/utils/summary';
import { useLiveGame } from '@/modules/game/hooks/use-live-game';
import { gameRoutes } from '@vodka-mp/contracts/game/routes';
import { Button } from '@heroui/react';
import { useMutation } from '@pollium/readable-react/query/useMutation';

const DOT: Record<StatusTone, string> = {
    [StatusTone.Good]: 'bg-success shadow-[0_0_8px] shadow-success',
    [StatusTone.Waiting]: 'bg-warning',
    [StatusTone.Bad]: 'bg-danger',
    [StatusTone.Quiet]: 'bg-muted'
};

const GameStatus = () => {
    const game = useLiveGame();
    const leave = useMutation(gameRoutes.leave);
    if(game.data === null) return null;

    const summary = summarize(game.data);

    return (
        <div role='status' aria-live='polite' className='flex max-w-md items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-sm text-muted'>
            <span aria-hidden='true' className={`size-2 shrink-0 rounded-full ${DOT[summary.tone]}`} />
            <span className='truncate'>{summary.text}</span>
            {summary.canLeave && (
                <Button size='sm' variant='ghost' isDisabled={leave.loading} onPress={() => { void leave.run(); }}>Leave</Button>
            )}
        </div>
    );
};

export default GameStatus;
