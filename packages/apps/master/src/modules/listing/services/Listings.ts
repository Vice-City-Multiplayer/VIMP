import ListingModel from '../models/Listing';
import { Announced, Listing } from '@vodka-mp/contracts/listing/domain';
import { ListingErrors } from '@vodka-mp/contracts/listing/errors';
import { formatAddress } from '@vodka-mp/udp/address';
import { queryServer } from '@vodka-mp/udp/query';
import { LessThan, MoreThan } from 'typeorm';

export const LISTING_TTL_MS = 90_000;
export const MAX_LISTINGS_PER_HOST = 8;

const PROBE_TIMEOUT_MS = 3000;
const IPV4_MAPPED = /^::ffff:/;

const listingOf = (row: ListingModel): Listing => ({
    address: row.address,
    name: row.name,
    desc: row.desc,
    players: row.players,
    max: row.max,
    version: row.version,
    locked: row.locked,
    seenAt: row.seenAt.toISOString()
});

const cutoffFrom = (now: Date) => new Date(now.getTime() - LISTING_TTL_MS);

export default class Listings{
    async list(now = new Date()): Promise<Listing[]>{
        const rows = await ListingModel.find({
            where: { seenAt: MoreThan(cutoffFrom(now)) },
            order: { players: 'DESC', name: 'ASC' }
        });
        return rows.map(listingOf);
    }

    async announce(ip: string, port: number): Promise<Announced>{
        const host = ip.replace(IPV4_MAPPED, '');
        const address = formatAddress({ host, port });
        await ListingModel.delete({ seenAt: LessThan(cutoffFrom(new Date())) });

        const listed = await ListingModel.findOneBy({ address });
        if(!listed && await ListingModel.countBy({ host }) >= MAX_LISTINGS_PER_HOST) throw ListingErrors.TooManyFromAddress();

        const probe = await queryServer({ host, port }, PROBE_TIMEOUT_MS);
        if(!probe) throw ListingErrors.Unreachable(address);

        const row = listed ?? ListingModel.create({ address, host });
        row.name = probe.info.name;
        row.desc = probe.info.desc;
        row.players = probe.info.players;
        row.max = probe.info.max;
        row.version = probe.info.ver;
        row.locked = probe.info.pw;
        row.seenAt = new Date();
        await row.save();

        return { address };
    }
}
