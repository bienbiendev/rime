import { getContext, setContext } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';

/** A group in an accordion: shown or hidden by its condition, open or folded. */
type Member = {
  visible: () => boolean;
  open: () => boolean;
  close: () => void;
};

/** Where a group sits in its accordion, the hidden groups left out. */
export type AccordionPlace = 'first' | 'middle' | 'last';

const KEY = Symbol('rime.accordion');

/**
 * The runs of members in a list of paths: a path that is no member ends a run.
 *
 * ```ts
 * chainsOf(['seo', 'social', '#2', 'links'], (path) => !path.startsWith('#'))
 * // [['seo', 'social'], ['links']]
 * ```
 */
export function chainsOf(order: string[], isMember: (path: string) => boolean): string[][] {
  const chains: string[][] = [];
  let chain: string[] = [];
  for (const path of order) {
    if (isMember(path)) {
      chain.push(path);
    } else if (chain.length) {
      chains.push(chain);
      chain = [];
    }
  }
  if (chain.length) chains.push(chain);
  return chains;
}

/**
 * Where `path` sits among the shown paths of its chain. None when it is not shown, or the only
 * one shown.
 *
 * ```ts
 * placeIn(['seo', 'social', 'links'], 'links', () => true)                 // 'last'
 * placeIn(['seo', 'social', 'links'], 'seo', (path) => path !== 'social')  // 'first'
 * placeIn(['seo', 'social'], 'seo', (path) => path !== 'social')           // null
 * ```
 */
export function placeIn(
  chain: string[],
  path: string,
  isShown: (path: string) => boolean
): AccordionPlace | null {
  const shown = chain.filter(isShown);
  const index = shown.indexOf(path);
  if (index === -1 || shown.length < 2) return null;
  if (index === 0) return 'first';
  return index === shown.length - 1 ? 'last' : 'middle';
}

/** The edges a folded card cuts, so that one card alone draws the hairline between two. */
export type AccordionCut = 'top' | 'bottom' | 'both';

/**
 * The edges a folded card cuts among the shown paths of its chain: its top one under another
 * card, its bottom one over an open card. An open card cuts nothing, as its fields may open a menu
 * past its edges; at most one card is open, so a hairline is always drawn once.
 *
 * ```ts
 * edgesCut(['seo', 'social'], 'social', () => false)                // 'top'
 * edgesCut(['seo', 'social'], 'seo', (path) => path === 'social')   // 'bottom'
 * edgesCut(['seo', 'social'], 'social', (path) => path === 'social') // null
 * ```
 */
export function edgesCut(
  shown: string[],
  path: string,
  isOpen: (path: string) => boolean
): AccordionCut | null {
  const index = shown.indexOf(path);
  if (index === -1 || shown.length < 2 || isOpen(path)) return null;
  const top = index > 0;
  const bottom = index < shown.length - 1 && isOpen(shown[index + 1]);
  if (top && bottom) return 'both';
  if (top) return 'top';
  if (bottom) return 'bottom';
  return null;
}

/**
 * The accordions of one field list: groups with `preview(false)` that follow each other. A field
 * of another kind between two of them ends an accordion, a group hidden by its condition does
 * not. An accordion is drawn as one block, and opens one group at a time.
 *
 * `order` is the paths of the list's fields as drawn, a field with no path of its own as `#index`:
 *
 * ```ts
 * ['seo', 'social', '#2', 'links']   // a tabs field in third place
 * ```
 */
export function setAccordionContext(order: () => string[]) {
  const members = new SvelteMap<string, Member>();
  const chains = $derived(chainsOf(order(), (path) => members.has(path)));
  const chainOf = (path: string) => chains.find((chain) => chain.includes(path)) ?? [];
  const others = (path: string) => chainOf(path).filter((other) => other !== path);
  const isShown = (path: string) => !!members.get(path)?.visible();
  const isOpen = (path: string) => !!members.get(path)?.open();

  return setContext(KEY, {
    /**
     * Adds a group; answers the function that takes it out. A group the browser remembers open
     * folds when another of its accordion is open already.
     */
    join(path: string, member: Member) {
      members.set(path, member);
      if (member.open() && others(path).some(isOpen)) {
        member.close();
      }
      return () => {
        if (members.get(path) === member) members.delete(path);
      };
    },

    /** Where the group sits in its accordion; none for a group alone. */
    place(path: string) {
      return placeIn(chainOf(path), path, isShown);
    },

    /** The edges the group cuts, folded in its accordion. */
    cut(path: string) {
      return edgesCut(chainOf(path).filter(isShown), path, isOpen);
    },

    /** A group opened: the others of its accordion fold. */
    opened(path: string) {
      for (const other of others(path)) members.get(other)?.close();
    }
  });
}

export type AccordionContext = ReturnType<typeof setAccordionContext>;

/** The accordions of the field list around: none outside one. */
export const getAccordionContext = () => getContext<AccordionContext | undefined>(KEY);
