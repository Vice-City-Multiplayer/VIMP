import { GameChangedPayload, ModsProgressPayload } from '../domain/events';

declare global{
    interface EventMap{
        'game.changed': GameChangedPayload;
        'mods.progress': ModsProgressPayload;
    }
}
