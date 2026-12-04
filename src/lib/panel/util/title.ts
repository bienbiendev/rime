import { t__ } from '#lib/core/i18n/index.js';

/** A document's label in the panel: its title, or "Untitled" in the panel language. */
export const titleOrUntitled = (title?: string | null) => title || t__('common.untitled');
