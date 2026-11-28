import type { ReactNode } from "react";

import type { FileAdapter, FileEntry } from "./adapter";
import type { MediaUploadForm } from "./media";

/** What a property's value is: text, a number, yes or no, or a date. */
export type PropertyType = "string" | "number" | "boolean" | "date";

/**
 * What a backend answered a form with, by its own keys: a message, or several, for each, as
 * Laravel's validation errors are (`{ "media.0.translations.en.title": ["The title field is
 * required."] }`). The media manager takes them as they came (`errors`), each of the fields it draws
 * finding its own by its `errorKey`, and each pick its own by `choiceErrorKey`.
 */
export type FieldErrors = Readonly<Record<string, string | readonly string[]>>;

/**
 * What a pick's field's `errorKey`, and the media manager's `choiceErrorKey`, are handed: which
 * pick it's about.
 */
export interface PropertyErrorKeyParams {
    /**
     * The pick's place in the order the app was handed the picks in, from 0, which the backend's
     * keys go by: as it was at Choose, however it's been moved since. Always 0 in an upload's or a
     * process form, which are about one thing.
     */
    index: number;
    /** The asset picked or processed; in an upload form, a stand-in for the files. */
    entry: FileEntry;
}

/**
 * Files uploaded into a part of an asset, which a property shows (`PropertyDefinition.upload`): a
 * video's subtitles, audio tracks or poster. What a part is, and what's made of the file, is the
 * backend's; the media manager only carries the file there, with what's asked of it.
 */
export interface PropertyUpload {
    /**
     * The part's name, handed to the adapter's `uploadPart` as the backend knows it, such as
     * "subtitles"; the property's `field` when left out.
     */
    part?: string;
    /**
     * The types of files it takes, in the file input's `accept` syntax (".vtt,.srt,text/vtt",
     * "audio/*"); the picker offers only those, and a file of another type is left out, saying so.
     * Any file when left out.
     */
    accept?: string;
    /** Several files at once, each an upload of its own, asked the part's form once; one when left out. */
    multiple?: boolean;
    /**
     * The Upload button's name and tooltip, in the app's language, such as "Add subtitles"; "Upload
     * to Subtitles" (`propertiesUploadTo`) when left out.
     */
    label?: string;
    /**
     * What's asked of the files before they're sent, as a library's `uploadForm` is: a subtitle's
     * language and whether it's forced, an audio track's language. Handed the files and the asset they
     * go into, it returns the form, or `null` when there's nothing to ask, and they're sent at once.
     * Shown over the asset's view, once a batch. What it holds goes to `uploadPart` with every file
     * (`UploadPartOptions.values`), which decides what it means. Its params say the asset and the part
     * (`MediaUploadFormParams.partOf`, `part`).
     */
    // `any`, so a form of values of the app's own shape fits, as a definition doesn't know their shape.
    form?(files: readonly File[], asset: FileEntry): MediaUploadForm<any> | null;
}

/** A choice of a property chosen from a list, with its label in the app's language. */
export interface PropertyOption<T> {
    value: T;
    label: string;
}

/**
 * What every definition has, whatever its type. `V` is its value as it's shown and edited, after
 * `valueGetter`. Its functions are methods, so a definition of a `V` of its own still fits in a list
 * of plain `PropertyDefinition`s.
 */
interface PropertyBase<V> {
    /**
     * Where its value is: the key it's read by from the entry's `values` (what the adapter's
     * `properties` hands over, or what a pick's fields hold), and saved under. Unique among the
     * definitions shown together.
     */
    field: string;
    /** In the app's language, as section labels are. Empty, its row is its own `render`'s alone. */
    label: string;
    /**
     * Whether it can be changed: saved through the adapter's `updateProperties` in the properties,
     * kept with the pick in a pick's fields. Properties are shown only unless they say so; a pick's
     * fields are there to be filled in unless they say otherwise.
     */
    editable?: boolean;
    /**
     * Whether the media manager's Edit fields… offers it for several assets at once, while it's
     * `editable`. One with an editor (`renderEdit`, or the built-in one of its type) is offered unless
     * this is false, as a name usually is one asset's alone; one drawn only by `render` is offered only
     * when it's true, as what it draws, such as a poster picked from a video's own frames, usually is.
     */
    editMany?: boolean;
    /** Marked as to be filled in. */
    required?: boolean;
    /**
     * In `MediaFields`, shown but off for now, as a form says while what it depends on is off: a
     * video's qualities while it isn't streamed. Not read in the properties, whose `editable` says
     * what can be changed there.
     */
    disabled?: boolean;
    /**
     * Where its errors are in the media manager's `errors`, for a pick's field: the backend's key
     * for it, made from the pick's place, ``({ index }) => `media.${index}.loop` ``, or its keys,
     * for a field holding several, such as a title in each language under tabs
     * (``({ index }) => ["en", "ar"].map((code) => `media.${index}.translations.${code}.title`)``).
     * Its messages then show under it and its control is marked as wrong. One the app draws reads
     * `errors` with `index` from its params only to mark finer parts of its own, such as the tab of
     * a language with an error. Not used in the properties, whose saves show their own failures.
     */
    errorKey?(params: PropertyErrorKeyParams): string | readonly string[];
    /** Gives it a button copying its text (`formattedValue`), e.g. for an address or a checksum. */
    copyable?: boolean;
    /**
     * Files can be uploaded into what it shows of an asset, a part of the asset's, such as its
     * subtitles or its audio tracks: in the media manager's asset view, an Upload button after its
     * value, shown even while it has none, opens the browser's file picker, the part's `form` is asked
     * of the files, and each goes to the adapter's `uploadPart` through the upload panel, the files
     * being sent listed under it. Once one is in, the asset's properties are asked for again, so it
     * shows here. Needs the adapter's `uploadPart`, a library that takes files and can be changed
     * there, and an asset allowing `write`. Only read in the asset view, of an asset, not a group.
     */
    upload?: PropertyUpload;
    /**
     * Its value from the raw one under `field`, or from anything of the entry's: cast, reached into,
     * or put together, such as a picture's size from `entry.media`; undefined where there's none.
     * Without it, the raw value.
     */
    valueGetter?(value: unknown, entry: FileEntry): V | undefined;
    /**
     * Its text, in place of what its kind or type writes, e.g. "4K" for a height of 2160. Only
     * asked while it has a value.
     */
    valueFormatter?(value: V, entry: FileEntry): string;
    /**
     * Draws it, in place of its text: the app's own way of showing it, which may be a control
     * changing it in place through `save`, as a poster's frames to pick from are. Return the app's
     * own component as an element, `(params) => <JobList {...params} />`, so it can hold state and
     * hooks: poll the app's API, or listen to its socket, to stay live.
     */
    render?(params: PropertyRenderParams<V>): ReactNode;
    /** Its editor, in place of its kind's or its type's, handed the value being edited. */
    renderEdit?(params: PropertyEditParams<V>): ReactNode;
}

interface StringProperty<V> extends PropertyBase<V> {
    type: "string";
    /** "url": shown as a link, opening in a new tab, and edited in a field for a URL. */
    kind?: "url";
    /** What it's chosen from, as a select. */
    options?: PropertyOption<string>[];
    /**
     * A list of values: chosen from `options`, or without them typed in, each added with Enter or a
     * comma, as tags are.
     */
    multiple?: boolean;
    /** Edited over several lines, e.g. a caption. */
    multiline?: boolean;
    maxLength?: number;
    /** Shown in its field while it's empty; for a list, in the field a value is typed in. */
    placeholder?: string;
    /** The language of what's typed, as a BCP 47 tag, and its direction; "auto" when omitted. */
    lang?: string;
    dir?: "ltr" | "rtl" | "auto";
}

interface NumberProperty<V> extends PropertyBase<V> {
    type: "number";
    /**
     * "size": bytes, written "4.2 MB". "duration": seconds, written as a clock does, "3:34". Neither
     * has an editor of its own: give `renderEdit` to edit one.
     */
    kind?: "size" | "duration";
    options?: PropertyOption<number>[];
    multiple?: boolean;
    min?: number;
    max?: number;
    step?: number;
}

interface DateProperty<V> extends PropertyBase<V> {
    type: "date";
    /** "datetime": with its time, shown and edited. A day without its time otherwise. */
    kind?: "datetime";
    /** Days or times to choose from, each as an ISO string, as the value is saved. */
    options?: PropertyOption<string>[];
    multiple?: boolean;
}

/** Yes or No, edited with a checkbox. It has no kinds, options or lists. */
interface BooleanProperty<V> extends PropertyBase<V> {
    type: "boolean";
}

/**
 * No type: entirely the app's own, such as renditions with how far each is along, or a poster's
 * frames to pick from. Nothing but `render` can draw it, so that's required; it's changed by
 * `render` saving it in place, or by `renderEdit`.
 */
interface CustomProperty<V> extends PropertyBase<V> {
    type?: never;
    render(params: PropertyRenderParams<V>): ReactNode;
}

/**
 * How one property is shown and edited, as a data grid's column is: its type decides how its value
 * is written and edited, its kind refines that, `options` make it a choice and `multiple` a list,
 * and the functions change what's shown, a little (`valueFormatter`) or all of it (`render`,
 * `renderEdit`). Written in the app's code, for the values the adapter hands over (`values`).
 */
export type PropertyDefinition<V = unknown> =
    | StringProperty<V>
    | NumberProperty<V>
    | DateProperty<V>
    | BooleanProperty<V>
    | CustomProperty<V>;

/** Properties shown together, under a title when they have one, set apart by a rule. */
export interface PropertyDefinitionGroup {
    id: string;
    title?: string;
    properties: PropertyDefinition[];
}

/** What a property's `render` and `renderEdit` are handed. */
export interface PropertyParams<V = unknown> {
    definition: PropertyDefinition<V>;
    /** Undefined while it has none, which only an editable property is shown with. */
    value: V | undefined;
    /** Its text: `valueFormatter`'s, else its kind's, else its type's. What Copy copies. */
    formattedValue: string;
    /**
     * The entry, or the media manager's asset, it's a property of. In an upload form, a stand-in for
     * the files about to be uploaded (see `files`).
     */
    entry: FileEntry;
    /** The adapter serving it, for a renderer asking it for more, e.g. through a method of its own. */
    adapter: FileAdapter;
    /** The id of its label, for a control of the app's to be named by (`aria-labelledby`). */
    labelId: string;
    /**
     * In a form's fields, the form's `errors`, for a field the app draws to mark finer parts of its
     * own by, with `index`: ``errors[`media.${index}.translations.ar.title`]`` for its Arabic tab. Its
     * messages are shown under it by its `errorKey`. Empty in the properties, and for a pick added
     * since the app was handed the picks, which the backend never saw.
     */
    errors: FieldErrors;
    /**
     * In a form's fields, the place the backend's keys go by (see `PropertyErrorKeyParams.index`): a
     * pick's in the order the app was handed the picks in, from 0, and 0 in an upload's or a process
     * form; undefined in the properties.
     */
    index?: number;
    /**
     * The id of the messages shown under it while its `errorKey` finds an error, for its control's
     * `aria-describedby`; undefined while there's none.
     */
    errorId?: string;
    /**
     * In a media manager's upload form (`MediaSection.uploadForm`), the files about to be uploaded,
     * which `entry` only stands in for (the first one's name and type, their size together, and no
     * id), as nothing is uploaded yet; undefined elsewhere.
     */
    files?: readonly File[];
    /**
     * In the media manager's Edit fields…, the assets or groups being changed together, which `entry`
     * only stands in for (the first one's name and kind, and no id); undefined elsewhere.
     */
    entries?: readonly FileEntry[];
}

export interface PropertyRenderParams<V = unknown> extends PropertyParams<V> {
    /**
     * Saves a new value, for a control changing it in place: through the adapter's
     * `updateProperties` in the properties, while the property is `editable`, the adapter can save
     * and the entry can change there, or into what the form holds at once in `MediaFields`, unless
     * it's `disabled`. Missing otherwise. Resolves with whether it was saved; a failure shows under it.
     */
    save?(value: V): Promise<boolean>;
    /** Whether a save of it is under way. */
    saving: boolean;
    /** In a pick's fields, whether its `errorKey` finds an error, which the control shows as wrong. */
    error?: boolean;
}

export interface PropertyEditParams<V = unknown> extends PropertyParams<V> {
    /** The id for its control, which its label is for. */
    id: string;
    /**
     * Sets the value being edited: in the properties, what their Save, Enter or the focus leaving
     * sends; in a pick's fields, the pick's value at once.
     */
    onChange(value: V | undefined): void;
    /** While it's saved, or it's `disabled`, when it can't be changed. */
    disabled: boolean;
    /**
     * Its save failed, in the properties, or its `errorKey` finds an error, in a pick's fields,
     * which the control shows as wrong.
     */
    error: boolean;
}
