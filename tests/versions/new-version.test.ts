import { PARAMS } from '#lib/core/constants.js';
import { VERSIONS_STATUS } from '#lib/core/prototype/shared/versions/constant.js';
import { filePathToBase64 } from '#lib/core/prototype/collection/upload/util/converter.server.js';
import test, { expect, type APIRequestContext } from '@playwright/test';
import path from 'path';
import { API_BASE_URL, signIn } from '../util.js';

const PASSWORD = process.env.TESTS_ADMIN_PASSWORD || 'a&1Aa&1A';
const ADMIN_EMAIL = process.env.TESTS_ADMIN_EMAIL || 'admin@email.com';
const signInSuperAdmin = signIn(ADMIN_EMAIL, PASSWORD);

/**
 * A new version holds the whole document: a field the update does not send takes the previous
 * version's value, and a field sent empty stays empty. On `news`, whose `published` is a date.
 */

type Headers = { cookie: string };

/** The `published` date of the document's newest version. */
const newestPublishedDate = async (request: APIRequestContext, headers: Headers, id: string) => {
  const response = await request.get(`${API_BASE_URL}/news/${id}?${PARAMS.LATEST}=true`, {
    headers
  });
  expect(response.status()).toBe(200);
  return (await response.json()).doc.attributes.published as string | null;
};

test('A new draft keeps a field not sent, and keeps a field cleared on purpose cleared', async ({
  request
}) => {
  const headers = await signInSuperAdmin(request);
  const created = await request.post(`${API_BASE_URL}/news`, {
    headers,
    data: {
      attributes: {
        title: 'New version',
        slug: `new-version-${Date.now()}`,
        published: '2026-01-01T00:00:00.000Z'
      },
      status: VERSIONS_STATUS.PUBLISHED
    }
  });
  expect(created.status()).toBe(200);
  const { id } = (await created.json()).doc;

  // Only the title is sent: the date comes from the published version.
  const titled = await request.patch(`${API_BASE_URL}/news/${id}?${PARAMS.FORK}=true`, {
    headers,
    data: { attributes: { title: 'New version, drafted' } }
  });
  expect(titled.status()).toBe(200);
  expect(Date.parse((await newestPublishedDate(request, headers, id))!)).toBe(
    Date.parse('2026-01-01T00:00:00.000Z')
  );

  // The date is sent empty: the new draft keeps it empty.
  const cleared = await request.patch(`${API_BASE_URL}/news/${id}?${PARAMS.FORK}=true`, {
    headers,
    data: { attributes: { published: null } }
  });
  expect(cleared.status()).toBe(200);
  expect(await newestPublishedDate(request, headers, id)).toBe(null);
});

/**
 * A new version's blocks are written once, by the create that makes it, and the version it
 * branches from stays as it was. On `medias`, `versions: true`: every save makes a new version.
 */
test('A new version writes its blocks once and leaves the previous version as it was', async ({
  request
}) => {
  const headers = await signInSuperAdmin(request);
  const base64 = await filePathToBase64(path.resolve(process.cwd(), 'tests/versions/leaves.jpg'));
  const texts = (doc: { sections: { text: string }[] }) => doc.sections.map((row) => row.text);

  const created = await request.post(`${API_BASE_URL}/medias`, {
    headers,
    data: {
      file: { base64, filename: 'blocks-once.jpg' },
      alt: 'blocks once',
      sections: [
        { type: 'caption', text: 'one' },
        { type: 'caption', text: 'two' }
      ]
    }
  });
  expect(created.status()).toBe(200);
  const v1 = (await created.json()).doc;

  // Keeps the first block, edits it, and adds one: a new version
  const updated = await request.patch(`${API_BASE_URL}/medias/${v1.id}`, {
    headers,
    data: {
      sections: [
        { id: v1.sections[0].id, type: 'caption', text: 'one, edited' },
        { type: 'caption', text: 'three' }
      ]
    }
  });
  expect(updated.status()).toBe(200);
  const v2 = (await updated.json()).doc;
  expect(v2.versionId).not.toBe(v1.versionId);
  expect(texts(v2)).toEqual(['one, edited', 'three']);

  const previous = await request.get(`${API_BASE_URL}/medias/${v1.id}?versionId=${v1.versionId}`, {
    headers
  });
  expect(texts((await previous.json()).doc)).toEqual(['one', 'two']);

  // Only the first block of v2 is kept, in place: no second `three` shows behind the one deleted
  const trimmed = await request.patch(`${API_BASE_URL}/medias/${v1.id}?versionId=${v2.versionId}`, {
    headers,
    data: { sections: [v2.sections[0]] }
  });
  expect(trimmed.status()).toBe(200);
  const reread = await request.get(`${API_BASE_URL}/medias/${v1.id}?versionId=${v2.versionId}`, {
    headers
  });
  expect(texts((await reread.json()).doc)).toEqual(['one, edited']);
});

/**
 * A new version is a copy that the save fills in: a save the validation refuses takes the copy
 * back, and the document keeps the versions it had. On `medias`, whose `alt` is required.
 */
test('A refused save leaves no new version behind', async ({ request }) => {
  const headers = await signInSuperAdmin(request);
  const base64 = await filePathToBase64(path.resolve(process.cwd(), 'tests/versions/leaves.jpg'));

  const created = await request.post(`${API_BASE_URL}/medias`, {
    headers,
    data: { file: { base64, filename: 'refused-save.jpg' }, alt: 'refused save' }
  });
  expect(created.status()).toBe(200);
  const { id } = (await created.json()).doc;

  const versions = async () => {
    const response = await request.get(
      `${API_BASE_URL}/medias--versions?where[ownerId][equals]=${id}&limit=100`,
      { headers }
    );
    expect(response.status()).toBe(200);
    return (await response.json()).docs.length as number;
  };
  expect(await versions()).toBe(1);

  const refused = await request.patch(`${API_BASE_URL}/medias/${id}`, {
    headers,
    data: { alt: '' }
  });
  expect(refused.ok()).toBe(false);
  expect(await versions()).toBe(1);
});
