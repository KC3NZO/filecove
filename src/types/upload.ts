// Internal to the package, not exported from the package entry.

import type { ConflictPolicy, FileAdapter, FileEntry, OperationOptions } from "./adapter";
import type { FolderRef } from "./section";

/**
 * Where an upload has got to: waiting for a free slot, being sent, or ended. Only failed and
 * cancelled uploads can be tried again.
 */
export type UploadStatus = "queued" | "uploading" | "done" | "failed" | "cancelled";

interface UploadBase {
    /** Unique within its queue. */
    id: number;
    /** Already known to take uploads, and for a folder to make folders. */
    adapter: FileAdapter;
    /** The folder it goes into. */
    folder: FolderRef;
    conflict: ConflictPolicy;
    /** What the library's upload form held for it, handed to the adapter's `upload` (`UploadOptions.values`). */
    values?: Readonly<Record<string, unknown>>;
    status: UploadStatus;
    /** How much has been sent, from 0 to 1, once the adapter has reported any. */
    progress?: number;
    /** Why it failed, as the adapter said, to show beside it. */
    error?: string;
    /**
     * The id of what it put in `folder`, once known, to show it there: a file's, once sent, when
     * the adapter's `upload` resolved with its entry, and a folder's once made, or found there to
     * merge into.
     */
    entryId?: string;
}

/** A file in the upload queue. Replaced, never mutated, as it moves along. */
export interface FileUploadItem extends UploadBase {
    kind: "file";
    file: File;
    /** Its entry once sent, when the adapter's `upload` resolved with it. */
    entry?: FileEntry;
    /** The backend already had the file, and handed that back (`UploadResult.existing`). */
    existing?: boolean;
    /**
     * The folders holding `entry`, outermost first, when the adapter said it isn't in `folder`
     * (`UploadResult.trail`), as it gave them: from a root or from above it.
     */
    trail?: readonly FolderRef[];
    /**
     * The asset whose file it's put in place of, through the adapter's `replace` rather than `upload`,
     * as it was when that was asked for; `folder` is the one it's in. `entry` is what `replace`
     * resolved with, when it said.
     */
    replaces?: FileEntry;
    /**
     * The asset it's sent into as a part of it, through the adapter's `uploadPart` rather than
     * `upload`; `folder` is the one the asset is in. `entry` is what `uploadPart` resolved with, when
     * it said.
     */
    partOf?: UploadPartTarget;
}

/** An asset a file is sent into as a part of it (`FileAdapter.uploadPart`). */
export interface UploadPartTarget {
    /** The asset, as it was when that was asked for. */
    entry: FileEntry;
    /** The part's name, handed to `uploadPart` (`PropertyUpload.part`). */
    part: string;
    /** What the property showing the part is called, in the app's language, for the upload panel's row. */
    label: string;
}

/** Something in a folder uploaded that failed: a file, or a folder with everything in it. */
export interface UploadFailure {
    kind: "file" | "folder";
    /** The names from the folder uploaded down to it, or that folder's own name for itself. */
    path: string[];
    /** A folder's files, none of which were uploaded. */
    files: number;
    /** Why, as the adapter said. */
    error?: string;
}

/**
 * A folder in the upload queue, with everything in it: its folders made with the adapter's
 * `createFolder`, and its files sent one call each, as files on their own are. Replaced, never
 * mutated, as it moves along. `error` is the first thing in it that failed.
 */
export interface FolderUploadItem extends UploadBase {
    kind: "folder";
    /** Its name in the folder it goes into. */
    name: string;
    /** How many files it holds, once it's been read; undefined meanwhile. */
    files?: number;
    /** Their size together, in bytes. */
    size: number;
    /** How many of its files are uploaded. */
    done: number;
    /** How many of its files couldn't be, those in folders that couldn't be made included. */
    failed: number;
    /** How many of its files were left out for their type. */
    skipped: number;
    /** The first things in it that failed, in the order they did, and how many more did. */
    failures: UploadFailure[];
    moreFailures: number;
    /**
     * The folder it made in `folder`, or merged into there, once known, as `createFolder` (or the
     * host's `makeFolder`) resolved with it, or as the host or a listing gave it.
     */
    entry?: FileEntry;
}

export type UploadItem = FileUploadItem | FolderUploadItem;

/** A folder to upload, with everything in it. */
export interface FolderContents {
    name: string;
    files: File[];
    folders: FolderContents[];
}

/**
 * A folder dropped, pasted or picked: its name at once, and what's in it only once read, since a
 * large one takes a while, so it's read as its upload starts.
 */
export interface FolderSource {
    name: string;
    read: () => Promise<FolderContents>;
}

/** What was dropped from outside, pasted, or picked with the browser's file or folder picker. */
export interface DroppedFiles {
    files: File[];
    folders: FolderSource[];
}

/** A folder to upload, as the check before queueing settled it. */
export interface FolderUpload {
    source: FolderSource;
    /** The name it's made under: the source's, or a free one to keep both. */
    name: string;
    /** The id of a folder of that name already there, to upload into instead, merging the two. */
    mergeInto?: string;
    /** That folder's entry, when the host has it, handed to `makeFolder` for the folders made in it. */
    merged?: FileEntry;
}

/**
 * Makes a folder of a folder upload in place of the adapter's `createFolder`, as a media library
 * makes its groups by its own rules: in `parentId`, named `name`, `parent` being that folder's entry,
 * when it's known, and resolving with the folder made. Rejecting fails that folder, with everything in
 * it, its error's message listed under the upload's row.
 */
export type FolderMaker = (
    parentId: string,
    name: string,
    parent: FileEntry | undefined,
    options: OperationOptions,
) => Promise<FileEntry>;

/** How folders are uploaded, besides where to and how names clash (`UploadQueue.addFolders`). */
export interface FolderUploadOptions {
    /** Files left out as the folders are read, such as those of types the section doesn't take. */
    accepts?: (file: File) => boolean;
    /** What a media library's upload form held, handed to the adapter's `upload` with every file. */
    values?: Readonly<Record<string, unknown>>;
    /** Makes each folder in place of the adapter's `createFolder`. */
    makeFolder?: FolderMaker;
    /** The entry of the folder they go into, when the host has it, `makeFolder`'s `parent` for the folders made there. */
    folderEntry?: FileEntry;
}

/**
 * What an upload goes by from now on, as a move took what it goes into to another section or library
 * (`UploadQueue.changeRules`).
 */
export interface UploadRules {
    /** The files taken there: a file on its own that isn't fails, and those of a folder are left out. */
    accepts: (file: File) => boolean;
    /** Why a file on its own isn't taken, shown on its row. */
    refusal?: string;
    /** Makes a folder upload's folders in place of the adapter's `createFolder`. */
    makeFolder?: FolderMaker;
}

/** A name the backend's own rules refuse (the adapter's `checkName`), with its message. */
export interface RefusedName {
    name: string;
    reason: string;
}

/**
 * Files and folders given to a media manager's library to upload, as its check before they're sent
 * sorted them: those to send, and those left out, by why.
 */
export interface MediaUploadCheck {
    files: File[];
    /** Files of types the library doesn't take (`acceptUploads`). */
    refused: File[];
    /**
     * Folders left out, as no group can be made of them at the level they were given to: the library
     * makes no groups there, or its group form refuses them (`MediaGroupForm.fromFolder`).
     */
    folders: FolderSource[];
    /**
     * Folders to make groups of, each with everything in it, under the name it's made by, or merged
     * into the group of its name there.
     */
    groups: FolderUpload[];
    misnamed: RefusedName[];
}

/**
 * Where a file uploaded into a media library's level is, when its adapter said more than its entry
 * (`UploadResult`): that the backend had it already, or put it in another group than that level.
 */
export interface UploadPlace {
    entry: FileEntry;
    /** The groups holding it, from its library's root, outermost first. */
    among: readonly FileEntry[];
    /** The backend had it already (`UploadResult.existing`). */
    existing: boolean;
    /** It isn't in the level it was uploaded into. */
    elsewhere: boolean;
}
