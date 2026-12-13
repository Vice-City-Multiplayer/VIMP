import SavedServerModel from '../models/SavedServer';
import { FavoriteInput, SavedServer } from '@sixm/contracts/saved/domain';

const RECENT_LIMIT = 12;

const savedOf = (row: SavedServerModel): SavedServer => ({
    id: row.id,
    address: row.address,
    favorite: row.favorite,
    joinedAt: row.joinedAt?.toISOString() ?? null
});

export default class SavedServers{
    async all(): Promise<SavedServer[]>{
        const rows = await SavedServerModel.find({ order: { joinedAt: 'DESC' } });
        return rows.map(savedOf);
    }

    async favorite({ address, favorite }: FavoriteInput): Promise<SavedServer>{
        const row = await this.#rowFor(address);
        row.favorite = favorite;
        return savedOf(await row.save());
    }

    async joined(address: string, at = new Date()){
        const row = await this.#rowFor(address);
        row.joinedAt = at;
        await row.save();
        await this.#forgetOldRecents();
    }

    async acceptsMods(address: string, hash: string){
        return (await SavedServerModel.findOneBy({ address }))?.acceptedMods === hash;
    }

    async acceptMods(address: string, hash: string){
        const row = await this.#rowFor(address);
        row.acceptedMods = hash;
        await row.save();
    }

    async #rowFor(address: string){
        return await SavedServerModel.findOneBy({ address }) ?? SavedServerModel.create({ address, favorite: false, joinedAt: null, acceptedMods: null });
    }

    async #forgetOldRecents(){
        const recents = await SavedServerModel.find({ where: { favorite: false }, order: { joinedAt: 'DESC' } });
        await Promise.all(recents.slice(RECENT_LIMIT).map((row) => row.remove()));
    }
}
