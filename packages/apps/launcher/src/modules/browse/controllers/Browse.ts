import BaseController, { Route } from '@pollium/readable/http/Controller';
import { Query } from '@pollium/readable/http/params';
import { BrowseQuery } from '@vimp/contracts/browse/domain';
import { browseRoutes } from '@vimp/contracts/browse/routes';
import ServerBrowser from '../services/ServerBrowser';

export default class BrowseController extends BaseController{
    #browser = new ServerBrowser();

    @Route(browseRoutes.list)
    list(@Query() query: BrowseQuery){
        return this.#browser.list(query.source);
    }
}
