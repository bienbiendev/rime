import { building, dev } from '$app/env';
import { handleAuth } from '#lib/core/auth/handler/index.server.js';
import { handleCORS } from '#lib/core/cors/handler.server.js';
import { logger } from '#lib/core/logger.server.js';
import { isHttpError, isRedirect, type RequestEvent } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import type { Config } from './config/types.js';
import { createPluginsHandler } from './plugins/plugins.server.js';
import { handleUploads } from './prototype/collection/upload/handler.server.js';
import { ensureAddresses } from './prototype/shared/url/addresses.server.js';
import type { Rime } from './rime.server.js';
import { handleRoutes } from './routes/handler.server.js';

/** `200 GET /panel/pages`. In dev only to the log file: SvelteKit prints every response itself. */
function logResponse(event: RequestEvent, status: number) {
  const { pathname, search } = event.url;
  logger.response(status, `${event.request.method} ${pathname}${search}`, { console: !dev });
}

/**
 * The first handle: puts the request's `rime` on `event.locals`, gives every `$url` page its
 * address once per process, logs the status of every response, and marks every panel response
 * `noindex, nofollow`.
 */
function createCMSHandler<const C extends Config>(rime: Rime<C>) {
  const handleCMS: Handle = async ({ event, resolve }) => {
    event.locals.rime = rime.createRimeContext(event) as any;
    // Once per process: every `$url` page missing an address gets one. A sub-request, an
    // `event.fetch` of one of the app's own routes, skips it: it runs inside a request that is
    // already awaiting it, so a `beforeRead` hook that fetches would otherwise wait on itself.
    if (!building && !event.isSubRequest) await ensureAddresses(event);
    const response = await resolve(event).catch((err) => {
      // Thrown by a later handle step, as handleAuth does: SvelteKit answers it
      logResponse(event, isHttpError(err) || isRedirect(err) ? err.status : 500);
      throw err;
    });
    logResponse(event, response.status);
    // A panel page stays out of search results, sign-in, forgot-password and reset-password
    // included: `routes.isPanel` leaves those three out
    if (event.params.panel !== undefined) {
      response.headers.set('x-robots-tag', 'noindex, nofollow');
    }
    return response;
  };

  return handleCMS;
}

/** Lets better-auth answer its own routes, `/api/auth/*`. Every other request goes on. */
function createBetterAuthHandler<const C extends Config>(rime: Rime<C>): Handle {
  return ({ event, resolve }) => svelteKitHandler({ event, resolve, auth: rime.auth, building });
}

/**
 * The handle list an app spreads into `sequence()` in `src/hooks.server.ts`. The order matters:
 * CORS before better-auth and auth, so `/api/auth/*` gets the same CORS as the rest of the API;
 * auth before the uploads, the plugins and the routes that read `event.locals.user`.
 */
export default async function <const C extends Config>(rime: Promise<Rime<C>>) {
  return [
    createCMSHandler(await rime),
    handleCORS,
    createBetterAuthHandler(await rime),
    handleAuth,
    // After the user is known: a private collection's file goes to its readers only
    handleUploads,
    ...createPluginsHandler(await rime),
    handleRoutes
  ];
}
