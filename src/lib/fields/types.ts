import type { OperationContext } from '#lib/core/pipeline/types.js';
import type { CollectionSlug } from '#lib/core/prototype/types.js';
import type { DocumentFormContext } from '#lib/panel/index.js';
import type { Dic } from '#lib/util/types.js';
import type { IconProps } from '@lucide/svelte';
import type { RequestEvent } from '@sveltejs/kit';
import type { Component } from 'svelte';
import type { User } from '#lib/core/auth/types.js';
import type { FieldPanelTableConfig } from '../panel/types.js';

export type { BlockRenderProps, BlocksField, BlocksFieldBlock } from './blocks/index.js';
export type { CheckboxField } from './checkbox/index.js';
export type { ComboBoxField } from './combobox/index.js';
export type { ComponentField } from './component/index.js';
export type { DateField } from './date/index.js';
export type { EmailField } from './email/index.js';
export type { GroupField, GroupRenderProps } from './group/index.js';
export type { LinkField } from './link/index.js';
export type { NumberField } from './number/index.js';
export type { RadioField } from './radio/index.js';
export type { RelationField } from './relation/index.js';
export type { RichTextField } from './rich-text/index.js';
export type { SelectField } from './select/index.js';
export type { SeparatorField } from './separator/index.js';
export type { SlugField } from './slug/index.js';
export type { TabsField } from './tabs/index.js';
export type { TextField } from './text/index.js';
export type { TextAreaField } from './textarea/index.js';
export type { TimeField } from './time/index.js';
export type { ToggleField } from './toggle/index.js';
export type { TreeField } from './tree/index.js';

/**
 * A field's own check of a value: `true`, or an error (a `RimeFormError` code or a message).
 * It runs in the panel as the user types and on the server before a save. `operation`, `id`,
 * `user` and `locale` are `undefined` in a panel form that edits no document (sign-in, password
 * reset).
 */
export type FieldValidationFunc<TConfig extends FormField = FormField, TData extends Dic = Dic> = (
  value: unknown,
  metas: {
    data: Partial<TData>;
    operation: 'create' | 'update' | undefined;
    id: string | undefined;
    user: User | undefined;
    locale: string | undefined;
    config: TConfig;
  }
) => true | string;

/** `id` is the document's id when the check has one; a create has none. */
type FieldAccessParams = { id?: string };
export type FieldAccess = (user: User | undefined, params?: FieldAccessParams) => boolean;
export type FieldWidth = '1/3' | '1/2' | '2/3';

// Base type for all fields
export type Field = {
  name: string;
  type: string;
  live?: boolean;
  condition?: (doc: any, siblings: any) => boolean;
  width?: FieldWidth;
  className?: string;
  component: Component<any>;
  cell: Component<any> | undefined;
  access: {
    create: FieldAccess;
    read: FieldAccess;
    update: FieldAccess;
  };
};

// Base type for fields that store data
export type FormField = Field & {
  hidden?: boolean;
  validate?: FieldValidationFunc<any>;
  required?: boolean;
  localized?: boolean;
  label?: string;
  hint?: string;
  table?: FieldPanelTableConfig;
  hooks?: FieldHooks;
  defaultValue?: DefaultValueFn<any> | unknown;
  /** When the default fills the field. Set by `defaultValue(value, { fill })`. */
  defaultFill?: DefaultFill;
  isEmpty: (value: unknown) => boolean;
  /** Kept on the base row of a versioned config, shared by every version. Set by `$root()`. */
  root?: boolean;
  /** The column gets a database index. Set by `$index()`. */
  index?: boolean;
  /** The column is `NOT NULL`, with this `DEFAULT`. Set by `$notNull()`. */
  notNull?: { default: string | number | boolean };
};

export type DefaultValueFn<T> = ({ event }: { event?: RequestEvent }) => T;

/**
 * When a default fills its field.
 *
 * ```ts
 * text('title').defaultValue('Untitled')                     // 'create': a new document starts with it
 * text('title').defaultValue('Untitled', { fill: 'save' })   // 'save': and a save never leaves it empty
 * ```
 */
export type DefaultFill = 'create' | 'save';

export type DefaultOptions = { fill?: DefaultFill };

export type FieldHookContext<T extends FormField = FormField> = {
  event: RequestEvent;
  /** The document Id being processed */
  documentId?: string;
  /** The full operation context */
  operation: OperationContext;
  /** The field config */
  config: T;
};

/** Field hook for client/server operations */
export type FieldHookShared<T extends FormField = any> = (
  value: any,
  context: { config: T; data: Dic }
) => any;

/**
 * An `onChange` hook: runs in the panel when the field takes a valid new value, with its siblings
 * and the form's field accessors.
 */
export type FieldHookClient = (
  value: any,
  context: {
    siblings: Record<string, any>;
    useField: DocumentFormContext['useField'];
    useBlocks: DocumentFormContext['useBlocks'];
    useTree: DocumentFormContext['useTree'];
  }
) => any;

/** Field hook for server-side operations */
export type FieldHook<T extends FormField = any> = (
  value: any,
  context: FieldHookContext<T>
) => any;

/**
 * Field hook run on a field's value when its document is duplicated, before the copy is created.
 * `doc` is the source document, `path` where the field sits in it, `slug` its collection.
 */
export type FieldHookDuplicate<T extends FormField = any> = (
  value: any,
  context: {
    event: RequestEvent;
    config: T;
    slug: CollectionSlug;
    path: string;
    locale?: string;
    doc: Dic;
  }
) => any;

type FieldHooks = {
  beforeRead?: FieldHook[];
  beforeSave?: FieldHook[];
  beforeValidate?: FieldHookShared[];
  beforeDuplicate?: FieldHookDuplicate[];
  onChange?: FieldHookClient[];
};

/**
 * A choice of a select, radio or combobox: `value` is stored, `label` is shown (the value,
 * capitalised, without it).
 */
export type Option = {
  value: string;
  label?: string;
};

/** An option with an icon shown beside its label, for a combobox. */
export type OptionWithIcon = {
  value: string;
  label?: string;
  icon?: Component<IconProps>;
};

/** A relation as stored: the target collection and document, with the row's own `id` once saved. */
export type RelationRef = { id?: string; relationTo: string; documentId: string };
/** A relation as a read answers it: the documents at depth 1 or more, refs at depth 0. */
export type RelationValue<T> = T[] | RelationRef[];
/** What a write takes for a relation: what a read answers, or bare ids. */
export type RelationInput<T> = RelationValue<T> | string[] | string;

/** What `form.useField(path)` answers: the value to read and write, and its state in the form. */
export type BaseUseFieldReturn = {
  path: string;
  value: any;
  readonly editable: boolean;
  readonly visible: boolean;
  readonly error: string | false;
};

/** The props of a group's `preview()` component: the group's fields, keyed by field name. */
export type FieldsPreviewProps = {
  fields: Record<string, BaseUseFieldReturn>;
};
