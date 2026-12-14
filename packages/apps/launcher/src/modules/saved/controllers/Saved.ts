import BaseController, { Route } from '@pollium/readable/http/Controller';
import { Body } from '@pollium/readable/http/params';
import { FavoriteInput } from '@vimp/contracts/saved/domain';
import { savedRoutes } from '@vimp/contracts/saved/routes';
import SavedServers from '../services/SavedServers';

export default class SavedController extends BaseController{
    #saved = new SavedServers();

    @Route(savedRoutes.favorite)
    favorite(@Body() input: FavoriteInput){
        return this.#saved.favorite(input);
    }
}
