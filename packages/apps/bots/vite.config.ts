import typia from '@typia/unplugin/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    plugins: [
        typia({ tsconfig: './tsconfig.json', cache: true })
    ],
    build: {
        ssr: 'src/cli.ts',
        target: 'node22',
        outDir: 'dist',
        rollupOptions: {
            output: { entryFileNames: 'bots.js' }
        }
    },
    ssr: {
        noExternal: true
    },
    test: {
        include: ['src/**/*.test.ts']
    }
});
