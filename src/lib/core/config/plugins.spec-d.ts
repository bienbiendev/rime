import { expectTypeOf, test } from 'vitest';
import type { Plugin } from '#lib/core/plugins/index.js';
import type { SMTPConfig } from '#lib/core/plugins/mailer/index.server.js';
import type { BuildConfig } from './build.server.js';
import type { Config } from './types.js';

type Seo = Plugin & { name: 'seo'; actions: { head: (doc: object) => Promise<string> } };
type Audience = Plugin & { name: 'audience' };
type Bare = { name: 'bare' };

type Adapter = Pick<Required<Config>, '$adapter'>;

// What `rime.<plugin>` reads for a config with these plugins, with and without `$smtp`.
type Plugins<C> = BuildConfig<C & Adapter & { $smtp: SMTPConfig }>['$InferPluginsServer'];
type PluginsNoSmtp<C> = BuildConfig<C & Adapter>['$InferPluginsServer'];

test('each plugin keeps its own key next to the others', () => {
  type P = Plugins<{ plugins: [Seo, Audience] }>;
  expectTypeOf<P>().not.toBeNever();
  expectTypeOf<P['seo']['head']>().toEqualTypeOf<(doc: object) => Promise<string>>();
  expectTypeOf<P>().toHaveProperty('audience');
});

test('a plugin without actions reads {}', () => {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  expectTypeOf<Plugins<{ plugins: [Seo, Bare] }>['bare']>().toEqualTypeOf<{}>();
});

test('no plugins leaves the core plugins', () => {
  expectTypeOf<Plugins<{ plugins: [] }>>().not.toBeNever();
  expectTypeOf<Plugins<{ plugins: [] }>>().toHaveProperty('cache');
  expectTypeOf<Plugins<{ plugins: [] }>>().toHaveProperty('sse');
  // A config with no `plugins` key.
  expectTypeOf<Plugins<unknown>>().toHaveProperty('cache');
  expectTypeOf<Plugins<unknown>>().toHaveProperty('sse');
});

test('without $smtp, each plugin keeps its own key too', () => {
  type P = PluginsNoSmtp<{ plugins: [Seo, Audience] }>;
  expectTypeOf<P>().not.toBeNever();
  expectTypeOf<P['seo']['head']>().toEqualTypeOf<(doc: object) => Promise<string>>();
  expectTypeOf<P>().toHaveProperty('audience');
});
