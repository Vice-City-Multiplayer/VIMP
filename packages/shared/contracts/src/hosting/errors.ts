import { defineErrors } from '@pollium/readable-contracts/errors';

export const HostingErrors = defineErrors({
    domain: 'Hosting',
    causes: {
        AlreadyRunning: 409,
        PortInUse: 409
    }
});
