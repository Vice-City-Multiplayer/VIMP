import BaseController, { Route } from '@pollium/readable/http/Controller';
import { updateRoutes } from '@sixm/contracts/updates/routes';
import Releases from '../services/Releases';

export default class UpdatesController extends BaseController{
    #releases = new Releases();

    @Route(updateRoutes.read)
    read(){
        return this.#releases.check();
    }
}
