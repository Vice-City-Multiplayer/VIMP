import BaseController, { Route } from '@pollium/readable/http/Controller';
import { Body } from '@pollium/readable/http/params';
import { FavoriteInput } from '@vodka-mp/contracts/saved/domain';
import { savedRoutes } from '@vodka-mp/contracts/saved/routes';
import SavedServers from '../services/SavedServers';

export default class SavedController extends BaseController{
    #saved = new SavedServers();

    @Route(savedRoutes.favorite)
    favorite(@Body() input: FavoriteInput){
        return this.#saved.favorite(input);
    }
}
