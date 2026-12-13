import { useLiveGame } from '@/modules/game/hooks/use-live-game';
import { gameCopy } from '@/shared/copy/domain-copy';
import { Game, PluginState } from '@vodka-mp/contracts/game/domain';
import { gameRoutes } from '@vodka-mp/contracts/game/routes';
import { Button, toast } from '@heroui/react';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { CircleAlert, CircleCheck, CircleX } from 'lucide-react';
import { ReactNode } from 'react';

const Check = {
    Ok: 'ok',
    Warn: 'warn',
    Fail: 'fail'
} as const;

type Check = typeof Check[keyof typeof Check];

const ICON: Record<Check, ReactNode> = {
    [Check.Ok]: <CircleCheck aria-label='OK' className='size-4 text-success' />,
    [Check.Warn]: <CircleAlert aria-label='Warning' className='size-4 text-warning' />,
    [Check.Fail]: <CircleX aria-label='Problem' className='size-4 text-danger' />
};

const PLUGIN_TEXT: Record<PluginState, [Check, string]> = {
    [PluginState.Current]: [Check.Ok, 'The mod is installed in VODKA\\mods'],
    [PluginState.Outdated]: [Check.Warn, 'The installed mod is outdated (it updates when you join with the game closed)'],
    [PluginState.Missing]: [Check.Warn, 'The mod is not installed yet (it installs when you join)']
};

const checksOf = (game: Game): [Check, string][] => [
    game.vodkaDir === null ? [Check.Fail, 'VODKA not found: type the folder that holds vodka.exe above'] : [Check.Ok, `VODKA found in ${game.vodkaDir}`],
    PLUGIN_TEXT[game.plugin],
    game.running ? [Check.Ok, 'The game is open'] : [Check.Warn, 'The game is closed'],
    ...(game.link !== null && !game.link.canSpawn ? [[Check.Fail, 'This game build is not 1.0.2.1: ViceHook cannot spawn the other players'] as [Check, string]] : [])
];

const InstallChecks = () => {
    const game = useLiveGame();
    const install = useMutation(gameRoutes.install);
    const open = useMutation(gameRoutes.openVodka);
    if(game.data === null) return null;

    const fail = (cause: unknown) => toast.danger(gameCopy(cause instanceof Error ? cause : null) ?? 'That did not work.');

    return (
        <section aria-label='Install checks' className='flex flex-col gap-3'>
            <ul className='flex flex-col gap-1.5'>
                {checksOf(game.data).map(([check, text]) => (
                    <li key={text} className='flex items-center gap-2 text-sm'>{ICON[check]}{text}</li>
                ))}
            </ul>
            <div className='flex gap-2'>
                <Button variant='secondary' isDisabled={install.loading} onPress={() => { void install.run().then(() => toast.success('Mod installed in VODKA'), fail); }}>
                    Reinstall the mod
                </Button>
                <Button variant='ghost' isDisabled={game.data.vodkaDir === null} onPress={() => { void open.run().catch(fail); }}>
                    Open VODKA
                </Button>
            </div>
        </section>
    );
};

export default InstallChecks;
