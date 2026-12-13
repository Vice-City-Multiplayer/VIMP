import 'reflect-metadata';
import '@/shared/environment';
import createApp from '@/core/Application';
import { hostedServer } from '@/modules/hosting/services/HostedServer';
import { listen } from '@pollium/readable/app/Application';
import { config } from '@/shared/config';
import { desktop } from '@/shared/desktop';

const app = createApp();

listen({
    start: async () => {
        await app.start();
        if(config.desktop) desktop.open(`http://127.0.0.1:${config.port}/`);
    },
    stop: async () => {
        await hostedServer.stop();
        await app.stop();
    }
});
