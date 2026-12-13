import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';

const API_PREFIX = '/api/';
const PAGE = 'index.html';

export const webAssets = (webDir: string) => async (app: FastifyInstance) => {
    await app.register(fastifyStatic, { root: webDir, wildcard: false });
    app.get('/*', (request, reply) => {
        if(request.url.startsWith(API_PREFIX)) return reply.callNotFound();
        return reply.sendFile(PAGE);
    });
};
