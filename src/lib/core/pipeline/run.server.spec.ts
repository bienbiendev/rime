import { RimeError } from '#lib/core/errors/index.js';
import { create } from '#lib/core/prototype/collection/definition.js';
import { block, blocks } from '#lib/fields/blocks/index.js';
import { text } from '#lib/fields/text/index.js';
import type { Dic } from '#lib/util/types.js';
import { describe, expect, it, vi } from 'vitest';
import { buildConfigMap } from './config-map/index.js';
import {
  runBeforeOperation,
  runDataHooks,
  runDocHooks,
  runUpdate,
  undoOnError
} from './run.server.js';

const base = { config: {} as any, event: {} as any, context: { params: {} } };

/** A hook that forgets `return args`. */
async function forgetsToReturn() {}

const refusal = (missing: string) =>
  expect.objectContaining({
    code: RimeError.OPERATION_ERROR,
    message: expect.stringContaining(`hook forgetsToReturn answered without ${missing}`)
  });

describe('a hook that answers without its arguments', () => {
  it('is named in the error of a beforeOperation chain', async () => {
    const run = runBeforeOperation({
      ...base,
      config: { $hooks: { beforeOperation: [forgetsToReturn] } } as any,
      operation: 'read'
    });
    await expect(run).rejects.toEqual(refusal('context'));
  });

  it('is named in the error of a data chain', async () => {
    const run = runDataHooks({ ...base, hooks: [forgetsToReturn], data: {}, operation: 'create' });
    await expect(run).rejects.toEqual(refusal('data, config, context'));
  });

  it('is named in the error of a document chain', async () => {
    const run = runDocHooks({ ...base, hooks: [forgetsToReturn], doc: {}, operation: 'read' });
    await expect(run).rejects.toEqual(refusal('doc, context'));
  });

  it('passes when the hook hands its arguments back', async () => {
    const run = runDocHooks({
      ...base,
      hooks: [async (args: any) => args],
      doc: { id: 'd' },
      operation: 'read'
    });
    expect((await run).doc).toEqual({ id: 'd' });
  });
});

describe('undoOnError', () => {
  it('runs the undo steps, newest first, then throws the same error', async () => {
    const ran: string[] = [];
    const undo = [async () => void ran.push('user'), async () => void ran.push('key')];
    const failure = new Error('insert failed');

    await expect(undoOnError(undo, () => Promise.reject(failure))).rejects.toBe(failure);
    expect(ran).toEqual(['key', 'user']);
  });

  it('runs no step when the write succeeds', async () => {
    const step = vi.fn(async () => {});
    await expect(undoOnError([step], async () => 'row')).resolves.toBe('row');
    expect(step).not.toHaveBeenCalled();
  });

  it('runs the steps after one that fails', async () => {
    const last = vi.fn(async () => {});
    const undo = [last, () => Promise.reject(new Error('undo failed'))];

    await expect(undoOnError(undo, () => Promise.reject(new Error('x')))).rejects.toThrow('x');
    expect(last).toHaveBeenCalled();
  });
});

describe('an update that fails before its children are written', () => {
  const config = create('spec_run_pages', {
    versions: true,
    fields: [blocks('sections', [block('paragraph').fields(text('text'))])]
  });
  const original = { id: 'p1', versionId: 'v1', sections: [] };
  const data = { sections: [{ type: 'paragraph', text: 'one' }] };

  /** An update of `original` whose hook made a copy, its undo step `takeBack`. */
  const update = (takeBack: () => Promise<void>, write: () => Promise<Dic>) => {
    const madeCopy = async (args: Dic) => {
      args.context.undo.push(takeBack);
      return args;
    };
    const adapter = {
      blocks: { create: async () => true },
      relations: {
        deleteFromPaths: async () => true,
        getAll: async () => [],
        create: async () => true
      }
    };
    return runUpdate({
      data,
      config: { ...config, $hooks: { beforeUpdate: [madeCopy] } } as any,
      event: { locals: { rime: { adapter } } } as any,
      context: {
        params: {},
        isSystemOperation: true,
        originalDoc: original as any,
        configMap: buildConfigMap(data, config.fields),
        originalConfigMap: buildConfigMap(original, config.fields),
        contentOwnerId: 'v2'
      },
      where: 'spec',
      write,
      reread: async () => ({ id: 'p1' }) as any
    });
  };

  it('takes back what its hooks wrote, then throws the same error', async () => {
    const takeBack = vi.fn(async () => {});
    const failure = new Error('write failed');

    await expect(update(takeBack, () => Promise.reject(failure))).rejects.toBe(failure);
    expect(takeBack).toHaveBeenCalledOnce();
  });

  it('takes nothing back when it is saved', async () => {
    const takeBack = vi.fn(async () => {});

    await update(takeBack, async () => ({ id: 'p1' }));
    expect(takeBack).not.toHaveBeenCalled();
  });
});
