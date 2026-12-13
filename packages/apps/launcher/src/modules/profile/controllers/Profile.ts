import BaseController, { Route } from '@pollium/readable/http/Controller';
import { Body } from '@pollium/readable/http/params';
import { ProfileUpdate } from '@vodka-mp/contracts/profile/domain';
import { profileRoutes } from '@vodka-mp/contracts/profile/routes';
import Profiles from '../services/Profiles';

export default class ProfileController extends BaseController{
    #profiles = new Profiles();

    @Route(profileRoutes.read)
    read(){
        return this.#profiles.read();
    }

    @Route(profileRoutes.update)
    update(@Body() change: ProfileUpdate){
        return this.#profiles.update(change);
    }
}
