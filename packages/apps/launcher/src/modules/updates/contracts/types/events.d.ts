import { UpdateChangedPayload } from '../domain/events';

declare global{
    interface EventMap{
        'update.changed': UpdateChangedPayload;
    }
}
