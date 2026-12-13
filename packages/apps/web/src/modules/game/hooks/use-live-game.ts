import { Game } from '@vodka-mp/contracts/game/domain';
import { gameGateway } from '@vodka-mp/contracts/game/gateway';
import { gameRoutes } from '@vodka-mp/contracts/game/routes';
import { useChannel } from '@pollium/readable-react/live/useChannel';
import { Query, useQuery } from '@pollium/readable-react/query/useQuery';

export const useLiveGame = (): Query<Game> => {
    const game = useQuery(gameRoutes.read);
    useChannel(gameGateway, { 'game.state': game.set });

    return game;
};
