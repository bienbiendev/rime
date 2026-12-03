import { expect, test, vi } from 'vitest';
import { ensureAddresses } from './prototype/shared/url/addresses.server.js';

vi.mock('$app/env', () => ({ building: false, dev: true }));
vi.mock('./logger.server.js', () => ({ logger: { response: () => {} } }));
vi.mock('./prototype/shared/url/addresses.server.js', () => ({ ensureAddresses: vi.fn() }));

const { default: createHandles } = await import('./handler.server.js');

/** `params` are the route's: `{ panel: 'panel' }` on a panel page, `{}` anywhere else. */
const eventOf = (isSubRequest: boolean, params: Record<string, string> = {}) =>
  ({
    isSubRequest,
    params,
    url: new URL('http://localhost/api/agenda'),
    request: new Request('http://localhost/api/agenda'),
    locals: {}
  }) as any;

const rime = { createRimeContext: () => ({}), config: { raw: { plugins: [] } } } as any;
const [handleCMS] = await createHandles(Promise.resolve(rime));
const resolve = async () => new Response('ok');

test("a sub-request is answered while the first request's address backfill is pending", async () => {
  // The backfill waits on a beforeRead hook that fetches the app's own `/api/agenda`
  let finish = () => {};
  vi.mocked(ensureAddresses).mockImplementation(
    () => new Promise<void>((resolve) => (finish = () => resolve()))
  );

  const first = handleCMS({ event: eventOf(false), resolve });
  const sub = await handleCMS({ event: eventOf(true), resolve });

  expect(sub.status).toBe(200);
  expect(ensureAddresses).toHaveBeenCalledOnce();
  finish();
  expect((await first).status).toBe(200);
});

test('a panel response says noindex, a response outside the panel does not', async () => {
  vi.mocked(ensureAddresses).mockResolvedValue();

  const panel = await handleCMS({ event: eventOf(false, { panel: 'panel' }), resolve });
  const front = await handleCMS({ event: eventOf(false), resolve });

  expect(panel.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  expect(front.headers.has('x-robots-tag')).toBe(false);
});
