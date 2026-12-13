import { readableConfig } from '@pollium/readable/app/vite';

export default readableConfig({
    ssr: {
        noExternal: [/^@sixm\//]
    },
    test: {
        hookTimeout: 120000
    }
});
