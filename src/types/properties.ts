// Internal to the package, not exported from the package entry.

import type { FileAdapter, FileEntry, PropertyField } from "./adapter";
import type { PropertyDefinition } from "./property-definition";
import type { FolderRef, Section } from "./section";
import type { FileUploadItem } from "./upload";

/**
 * An entry the properties panel shows, with what it knows of it from outside. The panel is meant
 * for the media manager too, so it knows nothing of sections or the file manager.
 */
export interface PropertiesItem {
    entry: FileEntry;
    /** The adapter serving it, which `properties` and `measure` are asked. */
    adapter: FileAdapter;
    /** Where it is, written out, e.g. "Website / src"; missing for a root, which is nowhere. */
    location?: string;
    /**
     * For an entry in a trash, where it was moved there from, written out as `location` is, shown
     * in its place, and when (`trashedAt`).
     */
    trashed?: { location: string; trashedAt?: Date };
    /**
     * How many entries a folder holds, from its own listing, when the entry doesn't say
     * (`childCount`), as for a section's root, which no listing holds.
     */
    childCount?: number;
    /** Asks for a new name for it; missing when it can't be renamed. */
    rename?: () => void;
    /** Opens the folder it's in and shows it there, for a search's result; missing otherwise. */
    openLocation?: () => void;
    /** Opens the folder it was moved to a trash from, for an entry in a trash; missing otherwise. */
    openOrigin?: () => void;
    /**
     * Whether its fields can't be edited here, though the adapter marks them editable: the folder
     * it's in can't change, as in a read-only section or a trash, or a move under way is moving it.
     */
    readOnly?: boolean;
    /** Told once its properties are saved, so what lists it can be listed again. */
    onUpdated?: () => void;
}

/**
 * Uploading into the parts of the one entry the panel shows (`PropertyDefinition.upload`), as the
 * media manager's asset view offers it: what the panel's Upload buttons ask for, and the files being
 * sent, which each property lists under it.
 */
export interface PartUploads {
    /**
     * Asks for files for a property's part: the host opens the browser's file picker and goes on from
     * there. `opener`, the button pressed, takes the focus back once what follows is over.
     */
    pick: (definition: PropertyDefinition, opener: HTMLElement) => void;
    /** The files being sent into the entry's parts, waiting, under way or failed, by the part's name. */
    items: ReadonlyMap<string, readonly FileUploadItem[]>;
    cancel: (id: number) => void;
    retry: (id: number) => void;
    /** Whether one that failed can be tried again now, as not while its asset is being moved. */
    canRetry: (item: FileUploadItem) => boolean;
}

/** A field of the backend's own the user can change in the properties: text, or a list of tags. */
export type EditableField = Extract<PropertyField, { type: "text" | "tags" }>;

/** A field's edit being saved, or that failed, with the value given, kept until it's saved or dropped. */
export type PropertySave =
    | { status: "saving"; value: unknown }
    | { status: "error"; value: unknown; error: unknown };

/**
 * What was asked of the adapter for the properties: on its way, with what's come so far when it
 * reports that, come, or failed with what it rejected with.
 */
export type Requested<T> =
    | { status: "loading"; progress?: T }
    | { status: "ready"; value: T }
    | { status: "error"; error: unknown };

/** A folder to count what's in, with the adapter that counts it. */
export interface CountTarget {
    entry: FileEntry;
    adapter: FileAdapter;
}

/** An entry `PropertiesSubject` names, with where it is. */
export interface SubjectEntry {
    entry: FileEntry;
    section: Section;
    /** Trail to the folder holding it, below the section's root. */
    trail: FolderRef[];
}

/**
 * What the file manager's properties panel shows: entries, which a search's results may have in
 * different folders, a folder itself, the open one or one whose menu asked, or nothing.
 */
export type PropertiesSubject =
    | { kind: "entries"; entries: SubjectEntry[]; inResults: boolean }
    | { kind: "folder"; section: Section; trail: FolderRef[] }
    | { kind: "none" };
