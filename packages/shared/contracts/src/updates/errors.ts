import { defineErrors } from '@pollium/readable-contracts/errors';

export const UpdateErrors = defineErrors({
    domain: 'Update',
    causes: {
        UpToDate: 409,
        NoInstaller: 409
    }
});
