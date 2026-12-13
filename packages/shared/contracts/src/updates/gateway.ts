import { gateway } from '@pollium/readable-contracts/gateway';
import { UpdateInstall } from './domain';

export const updateGateway = gateway<UpdateFrames>('/api/updates/live');

export interface UpdateFrame{
    type: 'update.install';
    data: UpdateInstall;
}

export type UpdateFrames = {
    [T in UpdateFrame['type']]: Extract<UpdateFrame, { type: T }>['data'];
};
