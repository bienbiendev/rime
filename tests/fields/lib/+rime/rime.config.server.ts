import { SMTP_HOST, SMTP_PASSWORD, SMTP_PORT, SMTP_USER } from '$app/env/private';
import { adapterSqlite } from '#lib/adapter-sqlite/index.server.js';
import { access } from '#lib/core/auth/access.js';
import { rime } from '$rime/config';
import { Accordions } from './accordions';
import { Articles } from './articles';
import { ContactLogs, Contacts, Notices, PrivateDocs, PrivateMedias, Reports } from './safety';
import { Defaults } from './defaults';
import { Homepage } from './homepage';
import { HooksTest } from './hooks-test';
import { Medias, Posters } from './medias';
import { Pages, Subscribers } from './pages';
import { BulletinFiles, Bulletins } from './read-only';
import { Events, Listings } from './listings';
import { ProductIdeas, Targets } from './targets';

export default rime({
  $adapter: adapterSqlite('fields.sqlite'),

  collections: [
    HooksTest,
    Targets,
    ProductIdeas,
    Medias,
    Posters,
    Pages,
    Defaults,
    Articles,
    Contacts,
    ContactLogs,
    PrivateMedias,
    PrivateDocs,
    Notices,
    Reports,
    Bulletins,
    BulletinFiles,
    Listings,
    Events,
    Subscribers,
    Accordions
  ],
  areas: [Homepage],

  // Any staff member enters the panel, not only admins (the default): the editor accounts of the
  // pages, hooks-ui, read-only and edit-lock tests sign in to it.
  panel: {
    $access: (user) => access.isStaff(user)
  },

  $smtp: {
    from: SMTP_USER,
    host: SMTP_HOST,
    port: SMTP_PORT,
    auth: {
      user: SMTP_USER,
      password: SMTP_PASSWORD
    }
  },

  localization: {
    locales: [
      { code: 'fr', label: 'Français' },
      { code: 'en', label: 'English' }
    ],
    default: 'fr'
  },

  staff: {
    roles: [{ value: 'editor' }]
  }
});
