import typia from '@typia/unplugin/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    plugins: [
        typia({ tsconfig: './tsconfig.json', cache: true })
    ],
    build: {
        ssr: 'src/server.ts',
        target: 'node22',
        outDir: 'dist',
        rollupOptions: {
            output: { entryFileNames: 'server.js' }
        }
    },
    ssr: {
        noExternal: true
    },
    test: {
        include: ['src/**/*.test.ts']
    }
});
