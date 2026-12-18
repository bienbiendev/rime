import { dev } from '$app/env';
import { siteNameOf } from '#lib/core/config/site-name.js';
import { apiInit } from '../api-init/index.server.js';
import { cache } from '../cache/index.js';
import type { Plugin } from '../index.js';
import { mailer } from '../mailer/index.server.js';
import { sse } from '../sse/index.server.js';
import type { PluginHost } from './types.js';

/** The plugins rime adds to every config, server half. Two of the four are conditional. */
export const defaultPlugins = (config: PluginHost): Plugin[] => [
  // The event stream, `$sse` says which keys an app opens
  sse(config.$sse),
  // Cache plugin, with default isEnabled: event => !event.locals.user
  cache(config.$cache || {}),
  // Init endpoint, dev only
  ...(dev ? [apiInit()] : []),
  ...(config.$smtp ? [mailer(config.$smtp, siteNameOf(config))] : [])
];
