import { readableConfig } from '@pollium/readable/app/vite';

export default readableConfig({
    ssr: {
        noExternal: [/^@vimp\//]
    },
    test: {
        hookTimeout: 120000
    }
});
