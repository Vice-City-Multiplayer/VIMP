import { defineErrors } from '@pollium/readable-contracts/errors';

export const GameErrors = defineErrors({
    domain: 'Game',
    causes: {
        VodkaNotFound: 409,
        PluginNotBundled: 500,
        GameRunning: 409,
        ModsNeedConsent: 409,
        CloseGameForMods: 409,
        ModsUnavailable: 502,
        UpdateVIMP: 426
    }
});
