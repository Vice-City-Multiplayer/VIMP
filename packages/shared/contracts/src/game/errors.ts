import { defineErrors } from '@pollium/readable-contracts/errors';

export const GameErrors = defineErrors({
    domain: 'Game',
    causes: {
        VodkaNotFound: 409,
        NameMissing: 409,
        PluginNotBundled: 500,
        GameRunning: 409
    }
});
