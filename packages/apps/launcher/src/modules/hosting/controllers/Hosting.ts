import BaseController, { Route } from '@pollium/readable/http/Controller';
import { Body } from '@pollium/readable/http/params';
import { HostSettings } from '@vodka-mp/contracts/hosting/domain';
import { hostingRoutes } from '@vodka-mp/contracts/hosting/routes';
import { hostedServer } from '../services/HostedServer';

export default class HostingController extends BaseController{
    @Route(hostingRoutes.read)
    read(){
        return hostedServer.state();
    }

    @Route(hostingRoutes.start)
    start(@Body() settings: HostSettings){
        return hostedServer.start(settings);
    }

    @Route(hostingRoutes.stop)
    stop(){
        return hostedServer.stop();
    }
}
