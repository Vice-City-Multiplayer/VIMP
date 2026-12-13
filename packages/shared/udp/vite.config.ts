import typia from '@typia/unplugin/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    plugins: [
        typia({ tsconfig: './tsconfig.json', cache: true })
    ],
    test: {
        include: ['src/**/*.test.ts']
    }
});
