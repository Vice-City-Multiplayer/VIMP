import { Listing } from '@vodka-mp/contracts/listing/domain';
import { listingRoutes } from '@vodka-mp/contracts/listing/routes';
import typia from 'typia';

const MASTER_TIMEOUT_MS = 5000;

interface ListingAnswer{
    data: Listing[];
}

interface MasterAnswers{
    addresses: string[];
    problems: string[];
}

const validateAnswer = typia.createValidate<ListingAnswer>();

const problemOf = (master: string, cause: unknown) => `${master}: ${cause instanceof Error ? cause.message : String(cause)}`;

export default class MasterLists{
    async listings(master: string): Promise<Listing[]>{
        const response = await fetch(new URL(listingRoutes.list.path, master), { signal: AbortSignal.timeout(MASTER_TIMEOUT_MS) });
        if(!response.ok) throw new Error(`answered ${response.status}`);

        const answer = validateAnswer(await response.json());
        if(!answer.success) throw new Error('did not answer a server list');
        return answer.data.data;
    }

    async addresses(masters: string[]): Promise<MasterAnswers>{
        const settled = await Promise.allSettled(masters.map((master) => this.listings(master)));
        const addresses: string[] = [];
        const problems: string[] = [];
        settled.forEach((result, index) => {
            if(result.status === 'fulfilled') addresses.push(...result.value.map((listing) => listing.address));
            else problems.push(problemOf(masters[index] ?? '', result.reason));
        });
        return { addresses, problems };
    }
}
