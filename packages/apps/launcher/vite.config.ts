import { readableConfig } from '@pollium/readable/app/vite';

export default readableConfig({
    ssr: {
        noExternal: [/^@vmp\//]
    },
    test: {
        hookTimeout: 120000
    }
});
