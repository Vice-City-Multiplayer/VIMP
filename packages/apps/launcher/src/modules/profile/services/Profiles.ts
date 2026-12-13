import ProfileModel from '../models/Profile';
import { playerName } from '../utils/player-name';
import { DEFAULT_MASTER } from '@sixm/contracts/listing/defaults';
import { Profile, ProfileUpdate } from '@sixm/contracts/profile/domain';

const profileOf = (row: ProfileModel): Profile => ({
    name: row.name,
    vodkaDir: row.vodkaDir,
    nametags: row.nametags,
    masters: row.masters
});

export default class Profiles{
    async row(): Promise<ProfileModel>{
        const existing = await ProfileModel.findOne({ where: {}, order: { createdAt: 'ASC' } });
        if(existing){
            if(existing.name !== '') return existing;
            existing.name = playerName();
            return existing.save();
        }

        return ProfileModel.create({ name: playerName(), vodkaDir: null, nametags: true, masters: [DEFAULT_MASTER], hosting: null }).save();
    }

    async read(): Promise<Profile>{
        return profileOf(await this.row());
    }

    async update(change: ProfileUpdate): Promise<Profile>{
        const row = await this.row();
        if(change.name !== undefined) row.name = change.name.trim() || playerName();
        if(change.vodkaDir !== undefined) row.vodkaDir = change.vodkaDir?.trim() || null;
        if(change.nametags !== undefined) row.nametags = change.nametags;
        if(change.masters !== undefined) row.masters = [...new Set(change.masters)];
        return profileOf(await row.save());
    }
}
