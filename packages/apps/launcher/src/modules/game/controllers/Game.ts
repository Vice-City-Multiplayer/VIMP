import BaseController, { Route } from '@pollium/readable/http/Controller';
import { Body, Query } from '@pollium/readable/http/params';
import { JoinInput, ModsQuery } from '@sixm/contracts/game/domain';
import { gameRoutes } from '@sixm/contracts/game/routes';
import GameSession from '../services/GameSession';
import { gameWatch } from '../services/GameWatch';

export default class GameController extends BaseController{
    #session = new GameSession();

    @Route(gameRoutes.read)
    read(){
        return this.#session.read();
    }

    @Route(gameRoutes.join)
    async join(@Body() input: JoinInput){
        const joined = await this.#session.join(input);
        await gameWatch.refresh();
        return joined;
    }

    @Route(gameRoutes.leave)
    async leave(){
        const game = await this.#session.leave();
        await gameWatch.refresh();
        return game;
    }

    @Route(gameRoutes.install)
    install(){
        return this.#session.install();
    }

    @Route(gameRoutes.mods)
    mods(@Query() query: ModsQuery){
        return this.#session.mods(query);
    }

    @Route(gameRoutes.openVodka)
    openVodka(){
        return this.#session.openVodka();
    }
}
