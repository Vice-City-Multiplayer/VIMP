import ProfileModel from '../models/Profile';
import { DEFAULT_MASTER } from '@vodka-mp/contracts/listing/defaults';
import { Profile, ProfileUpdate } from '@vodka-mp/contracts/profile/domain';

const profileOf = (row: ProfileModel): Profile => ({
    name: row.name,
    vodkaDir: row.vodkaDir,
    nametags: row.nametags,
    masters: row.masters
});

export default class Profiles{
    async row(): Promise<ProfileModel>{
        const existing = await ProfileModel.findOne({ where: {}, order: { createdAt: 'ASC' } });
        if(existing) return existing;

        return ProfileModel.create({ name: '', vodkaDir: null, nametags: true, masters: [DEFAULT_MASTER], hosting: null }).save();
    }

    async read(): Promise<Profile>{
        return profileOf(await this.row());
    }

    async update(change: ProfileUpdate): Promise<Profile>{
        const row = await this.row();
        if(change.name !== undefined) row.name = change.name.trim();
        if(change.vodkaDir !== undefined) row.vodkaDir = change.vodkaDir?.trim() || null;
        if(change.nametags !== undefined) row.nametags = change.nametags;
        if(change.masters !== undefined) row.masters = [...new Set(change.masters)];
        return profileOf(await row.save());
    }
}
