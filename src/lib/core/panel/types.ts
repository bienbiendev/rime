import type { Component } from 'svelte';
import type { IconProps } from '@lucide/svelte';
import type { User } from '#lib/core/auth/types.js';
import type { PanelLanguage } from '#lib/core/i18n/index.js';
import type { DashboardEntry } from '#lib/panel/pages/dashboard/types.js';
import type { BuiltCollectionClient } from '#lib/core/config/types.js';

/** The groups the panel's sidebar shows, and the icon each carries. */
export type NavigationConfig = {
  groups: Array<{ label: string; icon: Component<IconProps> }>;
};

/** What an author writes under `panel`. */
export type PanelConfig = {
  /** Whether a user enters the panel. Without it, admins only; checked by the auth handler. */
  $access?: (user: User | undefined) => boolean;
  /** Custom panel routes that render a given component */
  routes?: Record<string, CustomPanelRoute>;
  /** The panel language: 'en' or 'fr'. */
  language?: PanelLanguage;
  /** Sidebar navigation groups labels and icons */
  navigation?: NavigationConfig;
  /** Specific components */
  components?: {
    /** Dashboard header */
    header?: Component[];
    /** Collection header */
    collectionHeader?: Component<{ config: BuiltCollectionClient }>[];
    /** Full dashboard component */
    dashboard?: Component<{ entries: DashboardEntry[]; user?: User }>;
    /** Dashboard widgets */
    widgets?: DashboardWidget[];
  };
  /** a relative path from the "static" directory or an external url
   * @example
   * // for static/assets/custom.css
   * css : '/assets/custom.css'
   */
  css?: string;
};

export type CollectionPanelConfig<Doc = any> =
  | false
  | {
      /** Description for the collection, shown on its dashboard card */
      description?: string;
      /** Sidebar navigation group */
      group?: string;
      /** Dashboard settings */
      dashboard?:
        | {
            /** `'rows'` unless a feature prefers otherwise (upload: `'grid'`). */
            layout?: 'rows' | 'grid';
            /** How many documents the dashboard card lists: 3 in rows, 4 in a grid by default. */
            maxEntries?: number;
          }
        | false;
      /** Grid view settings */
      grid?: {
        /**
         * Fills the thumbnail frame of a card, in place of the image or the collection icon.
         *
         * ```ts
         * panel: { grid: { thumbnail: EventDate } }
         * ```
         */
        thumbnail?: Component<{ doc: Doc }>;
      };
    };

/**
 * A widget of the dashboard, and the corner it takes. `left` is the wide column, with the
 * collections; `right` the narrow one, with the areas. `top` comes before rime's own cards,
 * `bottom` after them.
 *
 * ```ts
 * widgets: [{ component: Stats }, { component: Help, placement: 'bottom-right' }]
 * ```
 */
export type DashboardWidget = {
  component: Component;
  /** `'top-left'` when none is set. */
  placement?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
};

export type CustomPanelRoute = {
  group?: string;
  label: string;
  icon?: Component<IconProps>;
  component: Component;
};
