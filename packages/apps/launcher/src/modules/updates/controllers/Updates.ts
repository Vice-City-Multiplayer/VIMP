import BaseController, { Route } from '@pollium/readable/http/Controller';
import { updateRoutes } from '@vimp/contracts/updates/routes';
import Releases from '../services/Releases';
import { updateInstaller } from '../services/UpdateInstaller';

export default class UpdatesController extends BaseController{
    #releases = new Releases();

    @Route(updateRoutes.read)
    read(){
        return this.#releases.check();
    }

    @Route(updateRoutes.install)
    install(){
        return updateInstaller.start();
    }
}
