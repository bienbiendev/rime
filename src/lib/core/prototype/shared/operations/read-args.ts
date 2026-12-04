/** What one document's read names, on any prototype. A collection adds the document's `id`. */
export type ReadArgs = {
  locale?: string | undefined;
  depth?: number;
  select?: string[];
  versionId?: string;
  /** The newest version, whatever its status; the published one otherwise. `PARAMS.LATEST`. */
  latest?: boolean;
  /**
   * Only what the document wrote in this locale: a field the locale has not written stays empty
   * instead of reading from the other locales. What a copy onto another row reads. A beforeRead
   * hook sees it as `context.params.ownValuesOnly`, to leave out a value it would fill in.
   */
  ownValuesOnly?: boolean;
};
