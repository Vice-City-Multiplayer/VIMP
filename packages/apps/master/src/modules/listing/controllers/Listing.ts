import BaseController, { Route } from '@pollium/readable/http/Controller';
import { Body, Ip } from '@pollium/readable/http/params';
import { AnnounceInput } from '@vodka-mp/contracts/listing/domain';
import { listingRoutes } from '@vodka-mp/contracts/listing/routes';
import Listings from '../services/Listings';

export default class ListingController extends BaseController{
    #listings = new Listings();

    @Route(listingRoutes.list)
    list(){
        return this.#listings.list();
    }

    @Route(listingRoutes.announce)
    announce(@Ip() ip: string, @Body() input: AnnounceInput){
        return this.#listings.announce(input.host ?? ip, input.port);
    }
}
