import BaseController, { Route } from '@pollium/readable/http/Controller';
import { Query } from '@pollium/readable/http/params';
import { BrowseQuery } from '@vodka-mp/contracts/browse/domain';
import { browseRoutes } from '@vodka-mp/contracts/browse/routes';
import ServerBrowser from '../services/ServerBrowser';

export default class BrowseController extends BaseController{
    #browser = new ServerBrowser();

    @Route(browseRoutes.list)
    list(@Query() query: BrowseQuery){
        return this.#browser.list(query.source);
    }
}
