/// <reference types="vite/client" />
import { readable } from '@pollium/readable/app/readable';
import { webAssets } from './web-assets';
import { config } from '@/shared/config';

const createApp = () => readable({
    name: 'vodka-mp',
    modules: import.meta.glob('../modules/*/*/*.ts'),
    plugins: async (app) => {
        if(config.webDir !== null) await app.register(webAssets(config.webDir));
    }
});

export default createApp;
