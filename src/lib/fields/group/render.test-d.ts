import type { GroupRenderProps } from '#lib/fields/types.js';
import type { Dic } from '#lib/util/types.js';
import type { Component } from 'svelte';
import { describe, expectTypeOf, it } from 'vitest';
import { group } from './index.js';

describe('GroupRenderProps', () => {
  it('hands the render the group value, its path and the locale the document is edited in', () => {
    expectTypeOf<GroupRenderProps['group']>().toEqualTypeOf<Dic>();
    expectTypeOf<GroupRenderProps['path']>().toEqualTypeOf<string>();
    expectTypeOf<GroupRenderProps['locale']>().toEqualTypeOf<string | undefined>();
  });

  it('is what group().render() takes', () => {
    expectTypeOf(group('hero').render).parameter(0).toEqualTypeOf<Component<GroupRenderProps>>();
  });
});
