import { defineErrors } from '@pollium/readable-contracts/errors';

export const ListingErrors = defineErrors({
    domain: 'Listing',
    causes: {
        Unreachable: 502,
        TooManyFromAddress: 429
    }
});
