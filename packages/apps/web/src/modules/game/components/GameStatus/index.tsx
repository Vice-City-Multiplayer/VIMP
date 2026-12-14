import { pingTone } from '@/modules/browse/utils/servers';
import { summarize, StatusTone } from '@/modules/game/utils/summary';
import { useLiveGame } from '@/modules/game/hooks/use-live-game';
import { gameRoutes } from '@vimp/contracts/game/routes';
import { useMutation } from '@pollium/readable-react/query/useMutation';

const TEXT: Record<StatusTone, string> = {
    [StatusTone.Good]: 'text-faint',
    [StatusTone.Waiting]: 'text-faint',
    [StatusTone.Bad]: 'text-ping-bad',
    [StatusTone.Quiet]: 'text-faint'
};

const GameStatus = () => {
    const game = useLiveGame();
    const leave = useMutation(gameRoutes.leave);
    if(game.data === null) return null;

    const summary = summarize(game.data);
    if(summary.tone === StatusTone.Quiet && !summary.canLeave) return null;
    const ping = summary.pingMs;

    return (
        <footer role='status' aria-live='polite' className={`flex h-[26px] shrink-0 items-center gap-3 px-4 text-[11.5px] ${TEXT[summary.tone]}`}>
            <span className='min-w-0 flex-1 truncate tabular-nums' title={summary.text}>
                {summary.text}
                {ping === undefined ? null : <> · <span className={pingTone(ping)}>{ping === null ? '?' : ping} ms</span></>}
            </span>
            {summary.canLeave ? (
                <button type='button' disabled={leave.loading} onClick={() => { void leave.run(); }} className='shrink-0 text-muted transition-colors hover:text-foreground disabled:opacity-50'>
                    Leave
                </button>
            ) : null}
        </footer>
    );
};

export default GameStatus;
