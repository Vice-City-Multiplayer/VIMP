import { readableConfig } from '@pollium/readable-react/app/vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default readableConfig({
    plugins: [
        react(),
        tailwindcss()
    ],
    server: {
        port: 5178,
        strictPort: true
    }
}, { api: 'http://127.0.0.1:7790', apiPrefix: '/api' });
