import { useLiveGame } from '@/modules/game/hooks/use-live-game';
import { gameCopy } from '@/shared/copy/domain-copy';
import { Game, LoaderState, PluginState } from '@vimp/contracts/game/domain';
import { gameRoutes } from '@vimp/contracts/game/routes';
import Section from '@/shared/components/Section';
import Tool from '@/shared/components/Tool';
import { toast } from '@heroui/react';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { CircleAlert, CircleCheck, CircleX, Download, ExternalLink } from 'lucide-react';
import { ReactNode } from 'react';

const Check = {
    Ok: 'ok',
    Warn: 'warn',
    Fail: 'fail'
} as const;

type Check = typeof Check[keyof typeof Check];

const ICON: Record<Check, ReactNode> = {
    [Check.Ok]: <CircleCheck aria-label='OK' className='size-3.5 shrink-0 text-ping-good' />,
    [Check.Warn]: <CircleAlert aria-label='Warning' className='size-3.5 shrink-0 text-ping-fair' />,
    [Check.Fail]: <CircleX aria-label='Problem' className='size-3.5 shrink-0 text-ping-bad' />
};

const PLUGIN_TEXT: Record<PluginState, [Check, string]> = {
    [PluginState.Current]: [Check.Ok, 'The mod is installed in VODKA\\mods'],
    [PluginState.Outdated]: [Check.Warn, 'The installed mod is outdated (it updates when you join with the game closed)'],
    [PluginState.Missing]: [Check.Warn, 'The mod is not installed yet (it installs when you join)']
};

const LOADER_TEXT: Record<LoaderState, [Check, string]> = {
    [LoaderState.Present]: [Check.Ok, 'ViceHook is installed beside vodka.exe'],
    [LoaderState.Foreign]: [Check.Warn, 'Another mod installed its own xinput1_4.dll or ViceHook.dll: VIMP keeps it and uses it'],
    [LoaderState.Missing]: [Check.Warn, 'ViceHook is not installed yet (it installs when you join with the game closed)']
};

const checksOf = (game: Game): [Check, string][] => [
    game.vodkaDir === null ? [Check.Fail, 'VODKA not found: set the folder above'] : [Check.Ok, `VODKA found in ${game.vodkaDir}`],
    PLUGIN_TEXT[game.plugin],
    ...(game.loader === undefined ? [] : [LOADER_TEXT[game.loader]]),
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
        <Section title='Install' note='Checked every few seconds.'>
            <ul aria-label='Install checks'>
                {checksOf(game.data).map(([check, text]) => (
                    <li key={text} className='flex min-h-10 items-center gap-2.5 border-b border-line px-4 py-2 text-[13px]'>{ICON[check]}<span className='min-w-0'>{text}</span></li>
                ))}
            </ul>
            <div className='flex justify-end gap-1.5 px-4 py-2.5'>
                <Tool icon={ExternalLink} label='Open VODKA' tone='ghost' isDisabled={game.data.vodkaDir === null} onPress={() => { void open.run().catch(fail); }} />
                <Tool icon={Download} label='Reinstall the mod' tone='outline' isDisabled={install.loading} onPress={() => { void install.run().then(() => toast.success('Mod installed in VODKA'), fail); }} />
            </div>
        </Section>
    );
};

export default InstallChecks;
