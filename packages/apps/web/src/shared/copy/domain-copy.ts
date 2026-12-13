import { GameErrors } from '@sixm/contracts/game/errors';
import { HostingErrors } from '@sixm/contracts/hosting/errors';
import { UpdateErrors } from '@sixm/contracts/updates/errors';
import { copyFor } from '@pollium/readable-react/errors/copy';

export const gameCopy = copyFor(GameErrors, {
    VodkaNotFound: 'VODKA was not found. Set the folder that holds vodka.exe in Settings.',
    PluginNotBundled: 'SixM.asi is missing next to the launcher. Reinstall SixM.',
    GameRunning: 'Close the game once to install the mod, then join again.',
    ModsNeedConsent: 'This server installs mods. Accept them to join.',
    CloseGameForMods: 'This server uses other mods. Close the game, then join again.',
    ModsUnavailable: 'Could not download this server\'s mods. Try again later.',
    UpdateSixM: 'This server needs a newer SixM. Update SixM, then join again.'
});

export const hostingCopy = copyFor(HostingErrors, {
    AlreadyRunning: 'Your server is already running.',
    PortInUse: 'Another program is using that port. Pick another one.'
});

export const updateCopy = copyFor(UpdateErrors, {
    UpToDate: 'You already have the latest SixM.',
    NoInstaller: 'The new release has no installer yet. Try again later.'
});
