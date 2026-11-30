import { RimeError } from '#lib/core/errors/index.js';
import { moveEditLock } from '#lib/core/prototype/shared/metas/lock.server.js';
import {
  VERSIONS_OPERATIONS,
  type VersionOperation
} from '#lib/core/prototype/shared/versions/strategy.js';
import type { Dic } from '#lib/util/types.js';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import {
  finishNewVersion,
  handleNewVersion,
  withCopiedRowIds
} from './handle-new-version.server.js';

vi.mock('#lib/core/prototype/shared/metas/lock.server.js', () => ({
  moveEditLock: vi.fn(async () => true)
}));

beforeEach(() => {
  vi.mocked(moveEditLock).mockClear();
});

// v1 holds one block, b1. Its copy is v2, where b1 is b7.
const original = {
  id: 'doc',
  versionId: 'v1',
  status: 'published',
  sections: [{ id: 'b1', type: 'text', text: 'one' }]
};
const copied = {
  ...original,
  versionId: 'v2',
  sections: [{ id: 'b7', type: 'text', text: 'one' }]
};

/** A rime whose versions table copies v1 into v2, and whose reads answer the copy. */
const fakeRime = () => {
  const versions = {
    copy: vi.fn(async () => ({ id: 'v2', rowIds: { b1: 'b7' } })),
    delete: vi.fn(async () => 'v2')
  };
  const findById = vi.fn(async () => copied);
  const prune = vi.fn(async () => []);
  return {
    versions,
    findById,
    prune,
    rime: {
      adapter: { collection: () => versions },
      collection: () => ({ system: () => ({ findById, delete: prune }) })
    }
  };
};

/** `handleNewVersion` on `news` for `operation`, with `data` sent by `user`. */
const run = async (args: {
  operation: VersionOperation;
  data: Dic;
  versions?: Dic;
  user?: Dic;
  params?: Dic;
}) => {
  const fake = fakeRime();
  const undo: (() => Promise<void>)[] = [];
  const result = (await handleNewVersion({
    config: {
      type: 'collection',
      slug: 'news',
      fields: [],
      versions: args.versions ?? { draft: true },
      _versions: { slug: 'news_versions' }
    },
    event: { locals: { rime: fake.rime, user: args.user } },
    data: args.data,
    operation: 'update',
    context: {
      versionOperation: args.operation,
      originalDoc: original,
      params: { id: 'doc', locale: 'en', ...args.params },
      undo
    }
  } as any)) as Dic;
  return { ...fake, result, undo };
};

describe('a new version', () => {
  const sent = {
    sections: [
      { id: 'b1', type: 'text', text: 'one, edited' },
      { type: 'text', text: 'two' }
    ]
  };

  test('is a copy of the row it starts from, made a draft that nobody holds', async () => {
    const { versions } = await run({ operation: VERSIONS_OPERATIONS.NEW_VERSION, data: sent });

    expect(versions.copy).toHaveBeenCalledWith({
      id: 'v1',
      data: { currentlyEditedBy: null, currentlyEditedAt: null, updatedBy: null, status: 'draft' }
    });
  });

  test('the update goes on on the copy, the rows it sends naming their copies', async () => {
    const { result, findById } = await run({
      operation: VERSIONS_OPERATIONS.NEW_VERSION,
      data: sent
    });

    expect(findById).toHaveBeenCalledWith(expect.objectContaining({ id: 'doc', versionId: 'v2' }));
    expect(result.context.originalDoc).toBe(copied);
    expect(result.context.contentOwnerId).toBe('v2');
    expect(result.data.sections).toEqual([
      { id: 'b7', type: 'text', text: 'one, edited' },
      { type: 'text', text: 'two' }
    ]);
  });

  test('a failed update takes the copy back', async () => {
    const { undo, versions } = await run({
      operation: VERSIONS_OPERATIONS.NEW_VERSION,
      data: sent
    });

    for (const step of undo) await step();
    expect(versions.delete).toHaveBeenCalledWith({ id: 'v2' });
  });

  test('the claim its maker holds on the original goes to the copy', async () => {
    await run({ operation: VERSIONS_OPERATIONS.NEW_VERSION, data: sent, user: { id: 's1' } });

    expect(moveEditLock).toHaveBeenCalledWith(
      expect.objectContaining({ doc: original, to: { id: 'doc', versionId: 'v2' }, userId: 's1' })
    );
  });
});

describe('a new auto-save', () => {
  const autoSave = {
    operation: VERSIONS_OPERATIONS.NEW_AUTO_SAVE_FROM_VERSION,
    versions: { draft: true, autoSave: true },
    params: { autoSave: true }
  };

  test('copies the row as an auto-save, with the status of the row it starts from', async () => {
    const { versions, result } = await run({
      ...autoSave,
      data: { status: 'draft', title: 'x' },
      user: { id: 's1' }
    });

    expect(versions.copy).toHaveBeenCalledWith({
      id: 'v1',
      data: { currentlyEditedBy: null, currentlyEditedAt: null, updatedBy: null, isAutoSave: true }
    });
    expect(result.data).toEqual({ title: 'x', isAutoSave: true });
  });

  test('belongs to a user: without one, nothing is copied', async () => {
    const fake = run({ ...autoSave, data: {} });

    await expect(fake).rejects.toMatchObject({ code: RimeError.UNAUTHORIZED });
  });
});

test('a version written in place is the row it was read from, and nothing is copied', async () => {
  const { versions, result } = await run({
    operation: VERSIONS_OPERATIONS.UPDATE_VERSION,
    data: { title: 'x' }
  });

  expect(versions.copy).not.toHaveBeenCalled();
  expect(result.context.contentOwnerId).toBe('v1');
  expect(result.data).toEqual({ title: 'x' });
});

describe('withCopiedRowIds', () => {
  test('names the copy of each row, at any depth, and leaves every other id as it is', () => {
    const data = {
      id: 'doc',
      menu: [{ id: 't1', _children: [{ id: 't2', page: [{ id: 'r1', documentId: 'p1' }] }] }],
      sections: [{ id: 'temp-1' }]
    };

    expect(withCopiedRowIds(data, { t1: 't8', t2: 't9', r1: 'r4' })).toEqual({
      id: 'doc',
      menu: [{ id: 't8', _children: [{ id: 't9', page: [{ id: 'r4', documentId: 'p1' }] }] }],
      sections: [{ id: 'temp-1' }]
    });
  });
});

describe('once a new version is saved', () => {
  /** `finishNewVersion` after `operation` wrote v2. */
  const finish = async (operation: VersionOperation, versions: Dic, user?: Dic) => {
    const fake = fakeRime();
    const retire = vi.fn(async () => []);
    fake.rime.collection = () => ({
      system: () => ({ findById: fake.findById, delete: user ? retire : fake.prune })
    });
    await finishNewVersion({
      config: { type: 'collection', slug: 'news', versions, _versions: { slug: 'news_versions' } },
      event: { locals: { rime: fake.rime, user } },
      doc: copied,
      operation: 'update',
      context: {
        versionOperation: operation,
        originalDoc: copied,
        contentOwnerId: 'v2',
        params: {}
      }
    } as any);
    return { ...fake, retire };
  };

  test('the versions beyond `maxVersions` go, oldest first, a published one kept', async () => {
    const { prune } = await finish(VERSIONS_OPERATIONS.NEW_VERSION, {
      draft: true,
      maxVersions: 3
    });

    expect(prune).toHaveBeenCalledWith({
      sort: '-updatedAt',
      query: {
        where: { and: [{ ownerId: { equals: 'doc' } }, { status: { not_equals: 'published' } }] }
      },
      offset: 3
    });
  });

  test("an auto-save retires the caller's other auto-saves of the document", async () => {
    const { retire } = await finish(
      VERSIONS_OPERATIONS.NEW_AUTO_SAVE_FROM_VERSION,
      { draft: true, autoSave: true },
      { id: 's1' }
    );

    expect(retire).toHaveBeenCalledWith({
      query: {
        where: {
          and: [
            { isAutoSave: { equals: true } },
            { updatedBy: { equals: 's1' } },
            { ownerId: { equals: 'doc' } },
            { id: { not_equals: 'v2' } }
          ]
        }
      }
    });
  });

  test('a version written in place prunes nothing', async () => {
    const { prune } = await finish(VERSIONS_OPERATIONS.UPDATE_VERSION, { maxVersions: 3 });

    expect(prune).not.toHaveBeenCalled();
  });
});
