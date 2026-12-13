import { GameChangedPayload } from '../domain/events';

declare global{
    interface EventMap{
        'game.changed': GameChangedPayload;
    }
}
