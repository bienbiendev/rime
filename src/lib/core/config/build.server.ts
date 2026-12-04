import type { SMTPConfig } from '#lib/core/plugins/mailer/index.server.js';
import { configureConfig } from './configure.js';
import { withPrototypeLists } from './build.js';
import { resolvePipelines } from '#lib/core/pipeline/build.server.js';
import { createRime, type Rime } from '../rime.server.js';
import { configurePlugins } from '#lib/core/plugins/configure.js';
import type { Config } from './types.js';

/** `rime(config)`: runs the config chain below, then boots rime with the result (`createRime`). */
export const buildConfig = <const C extends Config>(config: C): Promise<Rime<C>> => {
  const output = augmentConfig(config);
  return createRime(output as any as BuildConfig<C>);
};

/**
 * The config chain, one named step at a time:
 *
 * 1. `withPrototypeLists` — `collections` and `areas` exist, empty if the author named none.
 * 2. `configureConfig` — the six whole-config steps, in `config/configure.ts`.
 * 3. `configurePlugins` — the plugin layer, which can add collections of its own.
 * 4. `resolvePipelines` — every prototype config's `$hooks`, last.
 *
 * A literal sequence rather than a loop, which `inference.spec.ts` guards: the narrowing at each
 * step is what carries the slug literals through to `event.locals.rime`.
 */
function augmentConfig<T extends Config>(config: T) {
  const withLists = withPrototypeLists(config);
  const configured = configureConfig(withLists);
  const withPlugins = configurePlugins(configured);
  // Last, so *every* prototype config gets its pipeline from the same line — authored, derived by
  // a feature, or added by a plugin.
  //
  // A plugin appending to a collection's `$hooks` still lands where it should — `buildPipeline`
  // reads `$hooks` as the consumer layer and appends it after the placed hooks either way.
  const output = resolvePipelines(withPlugins);
  return output;
}

type InferCollections<C> = C extends { collections?: readonly any[] }
  ? {
      [
        K in NonNullable<C['collections']>[number] as K extends { slug: infer N }
          ? N extends string
            ? N
            : never
          : never
      ]: K;
    }
  : Record<string, never>;

type InferAreas<C> = C extends { areas?: readonly any[] }
  ? {
      [
        K in NonNullable<C['areas']>[number] as K extends { slug: infer N }
          ? N extends string
            ? N
            : never
          : never
      ]: K;
    }
  : Record<string, never>;

type InferCorePlugins<C extends Config> = {
  cache: import('#lib/core/plugins/cache/module.server.js').CacheActions;
  sse: import('#lib/core/plugins/sse/index.server.js').SSEActions;
} & (C['$smtp'] extends SMTPConfig
  ? { mailer: import('#lib/core/plugins/mailer/index.server.js').MailerActions }
  : Record<string, never>);

/** The config's own plugins: one key per plugin name, holding that plugin's actions. */
type ExtractCustomPlugins<C> = C extends { plugins: readonly (infer P)[] }
  ? {
      [K in P as K extends { name: infer N extends string } ? N : never]: K extends {
        name: string;
        actions?: infer A;
      }
        ? NonNullable<A>
        : never;
    }
  : Record<string, never>;

type InferPluginsServer<C extends Config> = InferCorePlugins<C> & ExtractCustomPlugins<C>;

export type BuildConfig<C extends Config = Config> = ReturnType<typeof augmentConfig<C>> & {
  readonly $InferAuthPlugins: C['$auth'] extends { plugins: any } ? C['$auth']['plugins'] : [];
  readonly $InferPluginsServer: InferPluginsServer<C>;
  readonly $InferCollections: InferCollections<C>;
  readonly $InferAreas: InferAreas<C>;
};
