import { readable } from '@pollium/readable/app/readable';
import { TestApp, useApp as useSharedApp } from '@pollium/readable/testing/harness';

export type { TestApp };

export const useApp = (): TestApp => useSharedApp({ createApp: () => readable() });
