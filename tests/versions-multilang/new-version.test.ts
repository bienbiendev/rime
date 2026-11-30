import { PARAMS } from '#lib/core/constants.js';
import test, { expect } from '@playwright/test';
import { API_BASE_URL, signIn } from '../util.js';

const PASSWORD = process.env.TESTS_ADMIN_PASSWORD || 'a&1Aa&1A';
const ADMIN_EMAIL = process.env.TESTS_ADMIN_EMAIL || 'admin@email.com';
const signInSuperAdmin = signIn(ADMIN_EMAIL, PASSWORD);

type Row = { id: string; text?: string; title?: string };
type Page = { id: string; versionId: string; sections: Row[]; list: Row[] };

/**
 * "Save in a new draft" on `pages`, which has drafts, a `sections` block list and a `list` tree:
 * the new draft holds each block and tree item once, and the draft it starts from stays as it was.
 */
test('A new draft writes its blocks and tree items once and leaves its original as it was', async ({
  request
}) => {
  const headers = await signInSuperAdmin(request);
  const texts = (page: Page) => page.sections.map((row) => row.text);
  const titles = (page: Page) => page.list.map((row) => row.title);

  const read = async (versionId: string): Promise<Page> => {
    const response = await request.get(
      `${API_BASE_URL}/pages/${v1.id}?locale=en&${PARAMS.VERSION_ID}=${versionId}`,
      { headers }
    );
    expect(response.status()).toBe(200);
    return (await response.json()).doc;
  };

  const created = await request.post(`${API_BASE_URL}/pages?locale=en`, {
    headers,
    data: {
      attributes: { title: 'New draft probe', slug: `new-draft-${Date.now()}`, isHome: false },
      sections: [
        { type: 'paragraph', text: 'one' },
        { type: 'paragraph', text: 'two' }
      ],
      list: [{ title: 'A' }]
    }
  });
  expect(created.status()).toBe(200);
  const v1: Page = (await created.json()).doc;

  // Keeps the first block and the tree item, edits the block, and adds one of each
  const forked = await request.patch(
    `${API_BASE_URL}/pages/${v1.id}?locale=en&${PARAMS.VERSION_ID}=${v1.versionId}&${PARAMS.FORK}=true`,
    {
      headers,
      data: {
        sections: [
          { ...v1.sections[0], text: 'one, edited' },
          { type: 'paragraph', text: 'three' }
        ],
        list: [v1.list[0], { title: 'B' }]
      }
    }
  );
  expect(forked.status()).toBe(200);
  const v2: Page = (await forked.json()).doc;
  expect(v2.versionId).not.toBe(v1.versionId);
  expect(texts(v2)).toEqual(['one, edited', 'three']);
  expect(titles(v2)).toEqual(['A', 'B']);

  const original = await read(v1.versionId);
  expect(texts(original)).toEqual(['one', 'two']);
  expect(titles(original)).toEqual(['A']);

  // Only the first block and tree item of v2 are kept: no second `three` or `B` shows behind them
  const trimmed = await request.patch(
    `${API_BASE_URL}/pages/${v1.id}?locale=en&${PARAMS.VERSION_ID}=${v2.versionId}`,
    { headers, data: { sections: [v2.sections[0]], list: [v2.list[0]] } }
  );
  expect(trimmed.status()).toBe(200);
  const reread = await read(v2.versionId);
  expect(texts(reread)).toEqual(['one, edited']);
  expect(titles(reread)).toEqual(['A']);

  await request.delete(`${API_BASE_URL}/pages/${v1.id}`, { headers });
});

/**
 * A new version copies the translations of the version it starts from as they are stored: a block
 * the save keeps keeps its French text, wherever the save moves it.
 */
test('A new version keeps the translations of the blocks it keeps, wherever they move', async ({
  request
}) => {
  const headers = await signInSuperAdmin(request);

  const created = await request.post(`${API_BASE_URL}/pages?locale=en`, {
    headers,
    data: {
      attributes: {
        title: 'Kept translations',
        slug: `kept-translations-${Date.now()}`,
        isHome: false
      },
      sections: [
        { type: 'paragraph', text: 'EN p' },
        { type: 'image', legent: 'EN i' }
      ]
    }
  });
  expect(created.status()).toBe(200);
  const { doc } = await created.json();
  const [paragraph, image] = doc.sections;
  const v1 = `${PARAMS.VERSION_ID}=${doc.versionId}`;

  const translated = await request.patch(`${API_BASE_URL}/pages/${doc.id}?locale=fr&${v1}`, {
    headers,
    data: {
      sections: [
        { ...paragraph, text: 'FR p' },
        { ...image, legent: 'FR i' }
      ]
    }
  });
  expect(translated.status()).toBe(200);

  // A new version in `en` with the two blocks swapped
  const forked = await request.patch(
    `${API_BASE_URL}/pages/${doc.id}?locale=en&${v1}&${PARAMS.FORK}=true`,
    { headers, data: { sections: [image, paragraph] } }
  );
  expect(forked.status()).toBe(200);
  const { versionId } = (await forked.json()).doc;

  const fr = await request.get(
    `${API_BASE_URL}/pages/${doc.id}?locale=fr&${PARAMS.VERSION_ID}=${versionId}`,
    { headers }
  );
  expect(fr.status()).toBe(200);
  expect((await fr.json()).doc.sections).toMatchObject([
    { type: 'image', legent: 'FR i' },
    { type: 'paragraph', text: 'FR p' }
  ]);

  await request.delete(`${API_BASE_URL}/pages/${doc.id}`, { headers });
});
