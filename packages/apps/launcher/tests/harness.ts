import createApp from '@/core/Application';
import { hostedServer } from '@/modules/hosting/services/HostedServer';
import { TestApp, useApp as useSharedApp } from '@pollium/readable/testing/harness';

export type { TestApp };

export const useApp = (): TestApp => useSharedApp({
    createApp,
    onReset: async () => {
        await hostedServer.stop();
    }
});
