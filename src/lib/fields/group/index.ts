import type {
  FieldBuilder,
  FieldNode,
  ValueNode
} from '#lib/core/fields/builders/field-builder.js';
import { joinMemberTypes } from '#lib/util/string.js';
import { FormFieldBuilder } from '#lib/core/fields/builders/form-field-builder.js';
import { localizeFields } from '#lib/core/fields/localize.js';
import type { Field, FieldsPreviewProps, FormField } from '#lib/fields/types.js';
import type { DocumentFormContext } from '#lib/panel/context/documentForm.svelte.js';
import type { Dic } from '#lib/util/types.js';
import type { Component, Snippet } from 'svelte';
import Group from './component/Group.svelte';

/** Empty: no value, or an object with no key. */
const isEmpty = (value: unknown) =>
  !!value === false ||
  (typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).length === 0);

export class GroupFieldBuilder extends FormFieldBuilder<GroupField> {
  constructor(name: string) {
    super(name, 'group');
    this.field.isEmpty = isEmpty;
  }

  get component() {
    return Group;
  }

  /** The fields inside; their values sit under the group's name: `seo.title`. */
  fields(...fields: FieldBuilder<Field>[]) {
    this.field.fields = this.field.localized ? localizeFields(fields) : fields;
    return this;
  }

  /** The group and every field in it localized, whichever of `fields()` and this comes first. */
  localized() {
    this.field.localized = true;
    this.field.fields = localizeFields(this.field.fields ?? []);
    return this;
  }

  /**
   * What the folded group shows under its name: a component given the fields and their values,
   * or `false` for its name alone. Groups with `preview(false)` that follow each other make an
   * accordion: one block, one group open at a time. A group with a `render()` stays alone.
   * @example
   * group('seo').preview(false).fields(text('title'), text('description'))
   */
  preview(component: Component<FieldsPreviewProps> | false) {
    this.field.preview = component;
    return this;
  }

  /**
   * The component drawn for the group on the stage of focus mode. Only a group placed in the
   * document or in a tab is drawn: deeper, in a block, a group or a tree item, the render is not
   * used, and the console says so. In the form, the group is then a card that opens focus mode.
   * @example
   * group('hero').fields(text('title'), blocks('cards', [card])).render(HeroRender)
   */
  render(component: Component<GroupRenderProps>) {
    this.field.render = component;
    return this;
  }

  /** The config as the panel and the server read it, its fields compiled too. */
  compile() {
    return { ...this.field, fields: this.field.fields.map((f) => f.compile()) };
  }

  /** `seo: { title?: string … }`, or nothing for a group with no field. */
  protected override generateType(): string {
    const fieldsTypes = joinMemberTypes(this.field.fields.map((field) => field.use.generateType()));
    return fieldsTypes ? `${this.name}: {${fieldsTypes}}` : '';
  }

  /** One branch, contributing no segment: the group's own name already is one. */
  protected override nodes(): FieldNode[] {
    return [{ segment: '', fields: this.field.fields }];
  }

  protected override nodesFor(value: unknown): ValueNode[] {
    return [{ segment: '', fields: this.field.fields, value }];
  }
}

export const group = (name: string) => new GroupFieldBuilder(name);

/****************************************************/
/* Types
/****************************************************/

export type GroupField = FormField & {
  type: 'group';
  name: string;
  label?: string;
  fields: FieldBuilder<Field>[];
  preview?: Component<FieldsPreviewProps> | false;
  render?: Component<GroupRenderProps>;
};

/**
 * What a group's render component receives: `BlockRenderProps`, with `group` where a block has
 * `block`.
 */
export type GroupRenderProps = {
  /** The group value, `{ title, image }`; `{}` while the document holds none. */
  group: Dic;
  /** `layout.hero` */
  path: string;
  /** The group's field builders, for `RenderFields` and the inline fields. */
  fields: FieldBuilder<Field>[];
  form: DocumentFormContext;
  /** The locale the document is edited in, `undefined` without localization. */
  locale: string | undefined;
  /**
   * The lists the group holds, drawn by name as a block's are: `children('cards')`, or
   * `children('more.cards')` for a list in a tab of the group.
   * @example
   * {@render children?.('cards', { class: 'cards' })}
   */
  children?: Snippet<[name?: string, options?: { class?: string }]>;
};
