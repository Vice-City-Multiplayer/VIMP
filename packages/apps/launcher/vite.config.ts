import { readableConfig } from '@pollium/readable/app/vite';

export default readableConfig({
    ssr: {
        noExternal: [/^@vodka-mp\//]
    },
    test: {
        hookTimeout: 120000
    }
});
