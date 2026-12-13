import { GameErrors } from '@vodka-mp/contracts/game/errors';
import { HostingErrors } from '@vodka-mp/contracts/hosting/errors';
import { copyFor } from '@pollium/readable-react/errors/copy';

export const gameCopy = copyFor(GameErrors, {
    VodkaNotFound: 'VODKA was not found. Set the folder that holds vodka.exe in Settings.',
    NameMissing: 'Type your player name at the top first.',
    PluginNotBundled: 'VodkaMP.asi is missing next to the launcher. Reinstall VODKA-MP.',
    GameRunning: 'Close the game once to install the mod, then join again.'
});

export const hostingCopy = copyFor(HostingErrors, {
    AlreadyRunning: 'Your server is already running.',
    PortInUse: 'Another program is using that port. Pick another one.'
});
