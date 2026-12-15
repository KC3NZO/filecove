import { freeName } from "../utils/names";
import { allows } from "../utils/permissions";

import type {
    ConflictPolicy,
    EntryPermissions,
    FileAdapter,
    FileEntry,
    FolderContents,
    FolderMaker,
    FolderRef,
    FolderUpload,
    FolderUploadOptions,
    UploadFailure,
    UploadItem,
    UploadPartTarget,
    UploadResult,
    UploadRules,
    UploadStatus,
} from "../types";

/** How many calls to the adapter run at once by default, files sent and folders made; the rest wait their turn. */
const MAX_ACTIVE = 3;

/** How often, at most, the folders uploads ended in are reported, in ms. */
const REPORT_INTERVAL = 1000;

/**
 * How many of the things that failed in a folder uploaded are listed, the rest only counted, so a
 * backend failing every file of a large folder doesn't have the list copied for each one.
 */
const LISTED_FAILURES = 100;

const isActive = (item: UploadItem) => item.status === "queued" || item.status === "uploading";

/**
 * What the adapter's `upload` resolved with, as an `UploadResult`: the entry alone made one, and
 * nothing for an adapter resolving with nothing.
 */
export const uploadResultOf = (sent: FileEntry | UploadResult | void): UploadResult | undefined =>
    !sent ? undefined : "entry" in sent ? sent : { entry: sent };

// Where a step of an upload has got to: waiting its turn, or for the folder it goes into, under way,
// or ended.
type StepState = "waiting" | "running" | "done" | "failed";

/** A file to send: one uploaded on its own, or one in a folder uploaded. */
interface FileStep {
    kind: "file";
    file: File;
    /** The folder of a folder upload it goes into; none for a file uploaded on its own. */
    into?: FolderStep;
    state: StepState;
    /** How much has been sent, from 0 to 1, once the adapter has reported any. */
    progress?: number;
    /** Whether sending it was tried before, so it may be there, from a call cut short by a cancel. */
    tried?: boolean;
    /** What the adapter resolved with once it's sent, when it said anything. */
    result?: UploadResult;
    /** The folder it went into has another id since, so the id it had there may mean nothing (`follow`). */
    lost?: boolean;
    /** The entry whose file it's put in place of, through the adapter's `replace`; none for an upload. */
    replaces?: FileEntry;
    /** The asset it's sent into as a part of it, through the adapter's `uploadPart`; none for an upload. */
    partOf?: UploadPartTarget;
}

/**
 * A folder of a folder upload, made with `createFolder`, or, when it's merged into a folder already
 * there, listed instead, so the folders in it that are there too are merged as well, and names a
 * file and a folder share are kept both.
 */
interface FolderStep {
    kind: "folder";
    name: string;
    /** The folder it's in; none for the folder uploaded, which goes into the upload's folder. */
    parent?: FolderStep;
    /** Its id, once made, or from the start for a folder merged into. */
    id?: string;
    /** Its entry, once made, or for a folder merged into, as listed, or as the host gave it. */
    entry?: FileEntry;
    merge: boolean;
    /**
     * Whether making it was tried before, so it may have been made, by a call that failed or was
     * cut short by a cancel after the backend had made it.
     */
    tried: boolean;
    /** What a folder merged into already holds, by name, once listed, when anything goes in it. */
    holds?: Map<string, FileEntry>;
    /**
     * The names in it, once opened, there and going in, that a folder going in made under a free
     * name has to stay clear of.
     */
    taken?: Set<string>;
    files: FileStep[];
    folders: FolderStep[];
    state: StepState;
}

type Step = FileStep | FolderStep;

/** An upload as the queue runs it: what it shows as, and the steps it's made of. */
interface Job {
    item: UploadItem;
    /** The folder uploaded, as the check settled it; none for a file on its own. */
    upload?: FolderUpload;
    /** The files taken: those of a folder upload that aren't are left out, and one on its own fails (`refusal`). */
    accepts?: (file: File) => boolean;
    refusal?: string;
    /** Makes a folder upload's folders in place of the adapter's `createFolder`. */
    makeFolder?: FolderMaker;
    /** The entry of the folder a folder upload goes into, when the host has it. */
    folderEntry?: FileEntry;
    /** A folder upload's folder, once read. */
    root?: FolderStep;
    /** Whether that folder, not read yet, is there already, to be found by its name (`follow`). */
    there?: boolean;
    reading: boolean;
    /** Every file to send, once known. */
    files: FileStep[];
    /** Steps that can start, in order, from `next` on. */
    ready: Step[];
    next: number;
    running: Map<Step, AbortController>;
    /** Whether a step has started since it was queued or tried again, so it counts as under way. */
    started: boolean;
    cancelled: boolean;
    /** Steps that failed, and of the files, those that did and those below folders that did. */
    failures: number;
    failedFiles: number;
    doneFiles: number;
    doneBytes: number;
    size: number;
    skipped: number;
    error?: string;
    /** What failed, the first `LISTED_FAILURES`, and how many more did. */
    listed: UploadFailure[];
    unlisted: number;
}

const isWaiting = (step: Step) => step.state === "waiting";

const messageOf = (error: unknown) => (error instanceof Error && error.message ? error.message : undefined);

/**
 * Fails a name the backend's own rules refuse (the adapter's `checkName`), with its message, before
 * anything is sent, as a folder's files and folders aren't checked until they're read.
 */
const checkName = (adapter: FileAdapter, name: string, kind: FileEntry["kind"], parentId: string) => {
    const refused = adapter.checkName?.(name, { kind, parentId });

    if (refused) {
        throw new Error(refused);
    }
};

// The files of a folder that couldn't be made or opened, those sent before it moved left out.
const countFiles = (folder: FolderStep): number =>
    folder.folders.reduce(
        (count, child) => count + countFiles(child),
        folder.files.filter((file) => file.state !== "done").length,
    );

/**
 * Has a folder made or merged into already, and those in it, found again by their names, as the one
 * it's in has another id now, so theirs may have changed with it. One that failed waits to be tried
 * again, and one never made has no id to lose.
 */
const findAgain = (folder: FolderStep) => {
    if (folder.id !== undefined) {
        folder.name = folder.entry?.name ?? folder.name;
        folder.id = undefined;
        folder.entry = undefined;
        folder.tried = true;
        folder.merge = false;
        folder.holds = undefined;

        if (folder.state === "done") {
            folder.state = "waiting";
        }
    }

    folder.folders.forEach(findAgain);
};

/**
 * A folder read, as steps: its files that `accepts` takes, collected in `found`, and its folders,
 * but those left with nothing once files of other types are left out, unless they were empty to
 * start with. `skipped` counts the files left out.
 */
const toSteps = (
    contents: FolderContents,
    parent: FolderStep | undefined,
    accepts: ((file: File) => boolean) | undefined,
    found: FileStep[],
    skipped: { count: number },
): FolderStep | null => {
    const folder: FolderStep = {
        kind: "folder",
        name: contents.name,
        parent,
        merge: false,
        tried: false,
        files: [],
        folders: [],
        state: "waiting",
    };
    const files = accepts ? contents.files.filter(accepts) : contents.files;

    skipped.count += contents.files.length - files.length;
    folder.files = files.map((file): FileStep => ({ kind: "file", file, into: folder, state: "waiting" }));
    folder.folders = contents.folders
        .map((child) => toSteps(child, folder, accepts, found, skipped))
        .filter((child): child is FolderStep => child !== null);

    const emptied =
        folder.files.length + folder.folders.length === 0 && contents.files.length + contents.folders.length > 0;

    if (emptied && parent) {
        return null;
    }

    folder.files.forEach((file) => found.push(file));

    return folder;
};

/**
 * Everything a folder holds, every page of it, by name, and its own permissions, as an upload, or a
 * copy from another adapter (`transferAcross`), merging into it or reading it needs it.
 */
export const listAll = async (adapter: FileAdapter, folderId: string, signal: AbortSignal) => {
    const holds = new Map<string, FileEntry>();
    let permissions: EntryPermissions | undefined;
    let cursor: string | undefined;

    do {
        const page = await adapter.list(folderId, { signal, cursor });

        if (page.nextCursor !== undefined && page.nextCursor === cursor) {
            throw new Error("The adapter's list handed back the cursor it was given.");
        }

        page.entries.forEach((entry) => holds.set(entry.name, entry));
        permissions ??= page.permissions;
        cursor = page.nextCursor;
    } while (cursor !== undefined);

    return { holds, permissions };
};

// The names from the folder uploaded down to a step in it, or that folder's own name for itself.
const pathOf = (step: Step) => {
    const names: string[] = [];

    for (let at: Step | undefined = step; at; at = at.kind === "file" ? at.into : at.parent) {
        if (at.kind === "file" || at.parent) {
            names.unshift(at.kind === "file" ? at.file.name : at.name);
        } else if (names.length === 0) {
            names.push(at.name);
        }
    }

    return names;
};

const statusOf = (job: Job): UploadStatus => {
    if (job.cancelled) {
        return "cancelled";
    }

    if (job.reading || job.running.size > 0) {
        return "uploading";
    }

    if (job.next < job.ready.length) {
        return job.started ? "uploading" : "queued";
    }

    return job.failures > 0 ? "failed" : "done";
};

/**
 * Files and folders waiting to be uploaded, being uploaded, or done with, independent of any view,
 * so uploads carry on in the background while the user browses. Each file is its own call to the
 * adapter, and so is each folder of a folder uploaded, made before what goes in it, with
 * `MAX_ACTIVE` calls running at once unless `setMaxActive` says otherwise. The item list is replaced, never mutated, so
 * `useSyncExternalStore` can compare it by identity.
 *
 * `onChanged` is told the folders that calls reaching the adapter ended in, done, failed or
 * cancelled, to list them again. It's called at most once every `REPORT_INTERVAL`, so a folder
 * taking many small files isn't listed again for each one. `keptBothName` words the name a folder
 * is made under beside a file of its name in a folder merged into, as `UploadLocaleText`'s does.
 */
export const createUploadQueue = (
    onChanged: (adapter: FileAdapter, folderIds: string[]) => void,
    keptBothName: (name: string, number: number) => string,
) => {
    let items: UploadItem[] = [];
    let nextId = 1;
    let active = 0;
    let maxActive = MAX_ACTIVE;
    const jobs = new Map<number, Job>();
    const listeners = new Set<() => void>();

    const notify = () => listeners.forEach((listener) => listener());

    // Folders waiting to be reported, by adapter. The first is reported at once, and any that
    // follow within `REPORT_INTERVAL` together at its end.
    const due = new Map<FileAdapter, Set<string>>();
    let timer: number | undefined;

    const report = () => {
        timer = undefined;

        if (due.size === 0) {
            return;
        }

        const reported = [...due];

        due.clear();
        timer = window.setTimeout(report, REPORT_INTERVAL);
        reported.forEach(([adapter, folderIds]) => onChanged(adapter, [...folderIds]));
    };

    const changed = (adapter: FileAdapter, folderIds: (string | undefined)[]) => {
        const ids = due.get(adapter) ?? new Set();

        folderIds.forEach((id) => id !== undefined && ids.add(id));
        due.set(adapter, ids);

        if (timer === undefined) {
            report();
        }
    };

    // The folder a step's call goes to: a file's folder, or the one a folder is made in.
    const targetOf = (job: Job, step: Step) => {
        const holder = step.kind === "file" ? step.into : step.parent;

        return holder ? holder.id : job.item.folder.id;
    };

    // Puts the job's item as it is now in the list.
    const show = (job: Job) => {
        const { id, adapter, folder, conflict, values } = job.item;
        const status = statusOf(job);
        const error = status === "failed" ? job.error : undefined;

        if (job.upload) {
            let sent = job.doneBytes;

            job.running.forEach((_, step) => {
                sent += step.kind === "file" ? step.file.size * (step.progress ?? 0) : 0;
            });

            job.item = {
                kind: "folder",
                id,
                adapter,
                folder,
                conflict,
                values,
                status,
                error,
                name: job.upload.name,
                files: job.root ? job.files.length : undefined,
                size: job.size,
                done: job.doneFiles,
                failed: job.failedFiles,
                skipped: job.skipped,
                failures: job.listed,
                moreFailures: job.unlisted,
                progress: job.size > 0 ? sent / job.size : undefined,
                entryId: job.root?.state === "done" ? job.root.id : undefined,
                entry: job.root?.state === "done" ? job.root.entry : undefined,
            };
        } else {
            const [step] = job.files;

            job.item = {
                kind: "file",
                id,
                adapter,
                folder,
                conflict,
                values,
                status,
                error,
                file: step.file,
                progress: step.progress,
                entryId: step.lost ? undefined : step.result?.entry.id,
                entry: step.lost ? undefined : step.result?.entry,
                existing: step.result?.existing,
                trail: step.lost ? undefined : step.result?.trail,
                replaces: step.replaces,
                partOf: step.partOf,
            };
        }

        items = items.map((item) => (item.id === id ? job.item : item));
    };

    // Once a folder is made, or listed to merge into, what goes in it can start, its folders first,
    // as they're quick to make. Those a folder merged into has are merged too, unless its
    // permissions say nothing can go in, and those whose name a file, or such a folder, has there
    // are made under a free name, one neither there nor going in beside them, since a folder never
    // takes a file's place and `createFolder` can't keep both.
    const opened = (job: Job, folder: FolderStep) => {
        const taken = new Set([
            ...(folder.holds?.keys() ?? []),
            ...folder.folders.map((child) => child.name),
            ...folder.files.map((step) => step.file.name),
        ]);

        folder.taken = taken;
        // One opened again, as it has another id since, may hold some done, under way or failed already.
        folder.folders.filter(isWaiting).forEach((child) => {
            const there = folder.holds?.get(child.name);

            if (there?.kind === "folder" && allows("write", there.permissions)) {
                child.id = there.id;
                child.entry = there;
                child.merge = true;
            } else if (there) {
                child.name = freeName(child.name, taken, { keptBothName });
                taken.add(child.name);
            }

            job.ready.push(child);
        });
        folder.files.forEach((file) => isWaiting(file) && job.ready.push(file));
    };

    // Readies every step waiting that can start, from the start, or after a failure, a cancel or a
    // folder found under another id. A folder made already isn't made again, nor a file sent sent
    // again, and what waits in a folder that isn't there yet comes once it is (`opened`).
    const requeue = (job: Job) => {
        job.ready = [];
        job.next = 0;

        const ready = (step: Step) => {
            if (!isWaiting(step)) {
                return;
            }

            if (step.kind === "file") {
                step.progress = undefined;
            }

            job.ready.push(step);
        };

        const visit = (folder: FolderStep) => {
            if (folder.state !== "done") {
                ready(folder);

                return;
            }

            folder.folders.forEach(visit);
            folder.files.forEach(ready);
        };

        if (job.root) {
            visit(job.root);
        } else {
            job.files.forEach(ready);
        }
    };

    // Has what failed wait again, as an upload is tried again.
    const resetFailed = (job: Job) => {
        const reset = (step: Step) => {
            if (step.state === "failed") {
                step.state = "waiting";
            }

            if (step.kind === "folder") {
                step.folders.forEach(reset);
            } else if (isWaiting(step)) {
                step.progress = undefined;
            }
        };

        job.files.forEach(reset);

        if (job.root) {
            reset(job.root);
        }
    };

    const start = (job: Job, step: Step) => {
        const controller = new AbortController();
        const { signal } = controller;
        const { adapter } = job.item;

        job.running.set(step, controller);
        job.started = true;
        step.state = "running";
        active += 1;

        if (step.kind === "file") {
            step.lost = undefined;
        }

        // A cancelled step no longer belongs to its job.
        const owns = () => job.running.get(step) === controller;

        const settle = (error?: unknown) => {
            const failed = error !== undefined;

            if (!owns()) {
                // A folder made after all, once its upload was cancelled, isn't made again.
                if (
                    !failed &&
                    job.cancelled &&
                    step.kind === "folder" &&
                    !step.merge &&
                    step.id !== undefined &&
                    isWaiting(step)
                ) {
                    step.state = "done";
                }

                return;
            }

            job.running.delete(step);
            active -= 1;
            step.state = failed ? "failed" : "done";

            if (failed) {
                const files = step.kind === "file" ? 1 : countFiles(step);
                const failure: UploadFailure = { kind: step.kind, path: pathOf(step), files, error: messageOf(error) };

                job.failures += 1;
                job.failedFiles += files;
                job.error ??= failure.error;

                // Only what's inside a folder upload is listed: a file's row shows its own error, and
                // so does a folder's, for the folder itself.
                const inside = job.upload && (step.kind === "file" || step.parent);

                if (inside && job.listed.length < LISTED_FAILURES) {
                    job.listed = [...job.listed, failure];
                } else if (inside) {
                    job.unlisted += 1;
                }
            } else if (step.kind === "file") {
                step.progress = 1;
                job.doneFiles += 1;
                job.doneBytes += step.file.size;
            } else {
                opened(job, step);
            }

            // Listing a folder to merge into, or finding one made already, changes nothing.
            if (step.kind === "file" || !step.merge) {
                changed(adapter, [targetOf(job, step), step.kind === "folder" ? step.id : undefined]);
            }

            show(job);
            pump();
            notify();
        };

        // Wrapped so an adapter that throws synchronously still ends up as a failure.
        Promise.resolve()
            .then(async () => {
                signal.throwIfAborted();

                // A folder merged into is listed when anything goes in it, for the folders in it to
                // merge, and for the names a file and a folder share, which are kept both. When its
                // own listing says nothing can go in, it's kept beside under a free name instead, as
                // one whose entry says so is, clear of the names in the folder it's in.
                if (step.kind === "folder" && step.merge) {
                    if (step.folders.length + step.files.length === 0) {
                        return;
                    }

                    const listed = await listAll(adapter, step.id as string, signal);

                    // An adapter may answer all the same once it's called off.
                    signal.throwIfAborted();

                    if (allows("write", listed.permissions)) {
                        step.holds = listed.holds;

                        return;
                    }

                    const taken =
                        step.parent?.taken ??
                        new Set((await listAll(adapter, targetOf(job, step) as string, signal)).holds.keys());

                    signal.throwIfAborted();
                    step.name = freeName(step.name, taken, { keptBothName });
                    taken.add(step.name);
                    step.merge = false;
                    step.id = undefined;
                    step.entry = undefined;

                    if (job.upload && !step.parent) {
                        job.upload = { ...job.upload, name: step.name };
                    }
                }

                // Made already by an earlier try, it's taken as it is, merged into in case anything
                // went in since, rather than failing as its name is taken.
                if (step.kind === "folder" && step.tried) {
                    const there = (await listAll(adapter, targetOf(job, step) as string, signal)).holds.get(
                        step.name,
                    );

                    signal.throwIfAborted();

                    if (there?.kind === "folder") {
                        const holds =
                            step.folders.length + step.files.length > 0
                                ? (await listAll(adapter, there.id, signal)).holds
                                : undefined;

                        signal.throwIfAborted();
                        step.id = there.id;
                        step.entry = there;
                        step.merge = true;
                        step.holds = holds;

                        return;
                    }
                }

                if (step.kind === "folder") {
                    if (!job.makeFolder && !adapter.createFolder) {
                        throw new Error("Not supported here.");
                    }

                    const into = targetOf(job, step) as string;
                    // The folder it goes in, for the host's way of making it.
                    const parent = step.parent ? step.parent.entry : job.folderEntry;

                    checkName(adapter, step.name, "folder", into);
                    step.tried = true;

                    // The host's way, or else the adapter's.
                    const made = job.makeFolder
                        ? await job.makeFolder(into, step.name, parent, { signal })
                        : await adapter.createFolder?.(into, step.name, { signal });

                    if (!made) {
                        throw new Error("Not supported here.");
                    }

                    // Called off, it only counts while its upload stays cancelled, and the folder it
                    // went in has the id it had.
                    if (!owns() && !(job.cancelled && isWaiting(step) && targetOf(job, step) === into)) {
                        return;
                    }

                    step.id = made.id;
                    step.entry = made;

                    return;
                }

                const progress = (loaded: number, total: number) => {
                    if (owns() && total > 0) {
                        step.progress = Math.min(Math.max(loaded / total, 0), 1);
                        show(job);
                        notify();
                    }
                };

                if (!step.into && job.accepts && !job.accepts(step.file)) {
                    throw new Error(job.refusal);
                }

                // A file put in an asset's place keeps the asset's name and id, so there's no name to
                // check nor anything for it to clash with.
                if (step.replaces) {
                    if (!adapter.replace) {
                        throw new Error("Not supported here.");
                    }

                    const replaced = await adapter.replace(step.replaces, step.file, {
                        signal,
                        values: job.item.values,
                        onProgress: progress,
                    });

                    step.result = replaced ? { entry: replaced } : undefined;

                    return;
                }

                // A file sent into a part of an asset goes to the asset, not into a folder, so there's
                // no name to check in one nor anything for it to clash with.
                if (step.partOf) {
                    if (!adapter.uploadPart) {
                        throw new Error("Not supported here.");
                    }

                    const now = await adapter.uploadPart(step.partOf.entry, step.partOf.part, step.file, {
                        signal,
                        values: job.item.values,
                        onProgress: progress,
                    });

                    step.result = now ? { entry: now } : undefined;

                    return;
                }

                if (!adapter.upload) {
                    throw new Error("Not supported here.");
                }

                // A folder made for the upload has nothing to clash with but the file's own earlier
                // try, which it replaces. One merged into takes the upload's choice, which merged it,
                // but a file whose name a folder, or a file that can't be written, has there is kept
                // beside it, never put in its place.
                const ownFolder = step.into && !step.into.merge;
                const there = step.into?.holds?.get(step.file.name);
                const kept = there && (there.kind === "folder" || !allows("write", there.permissions));
                let conflict = job.item.conflict;

                if (ownFolder) {
                    conflict = step.tried ? "replace" : "keepBoth";
                } else if (kept && conflict === "replace") {
                    conflict = "keepBoth";
                }

                checkName(adapter, step.file.name, "file", targetOf(job, step) as string);
                step.tried = true;

                const sent = await adapter.upload(step.file, targetOf(job, step) as string, {
                    signal,
                    conflict,
                    values: job.item.values,
                    onProgress: progress,
                });

                step.result = uploadResultOf(sent);
            })
            .then(
                () => settle(),
                // Kept apart from a success even when the adapter rejects with nothing.
                (error: unknown) => settle(error ?? new Error()),
            );

        show(job);
    };

    // Leaves a file of a folder upload out for its type, as if it had been as the folder was read.
    const leaveOut = (job: Job, step: FileStep, folder: FolderStep) => {
        folder.files = folder.files.filter((file) => file !== step);
        job.files = job.files.filter((file) => file !== step);
        job.size -= step.file.size;
        job.skipped += 1;
    };

    // Starts steps that can, in the order their uploads were added, while there are free slots.
    const pump = () => {
        for (const job of jobs.values()) {
            let left = false;

            while (active < maxActive && job.next < job.ready.length) {
                const step = job.ready[job.next];

                // Only where its rules have changed since it was read, as it was held to them then.
                if (step.kind === "file" && step.into && job.accepts && !job.accepts(step.file)) {
                    leaveOut(job, step, step.into);
                    left = true;
                } else {
                    start(job, step);
                }

                job.next += 1;
            }

            if (job.next > 0 && job.next === job.ready.length) {
                job.ready = [];
                job.next = 0;
            }

            if (left) {
                show(job);
            }

            if (active >= maxActive) {
                break;
            }
        }
    };

    // Reads a folder upload's folder, then queues what's in it, unless it was cancelled meanwhile.
    const read = (job: Job) => {
        job.reading = true;
        (job.upload as FolderUpload).source.read().then(
            (contents) => {
                // As it is by now, as a move may have changed where it goes meanwhile (`follow`).
                const upload = job.upload as FolderUpload;
                const found: FileStep[] = [];
                const skipped = { count: 0 };
                const root = toSteps(contents, undefined, job.accepts, found, skipped) as FolderStep;

                root.name = upload.name;
                root.id = upload.mergeInto;
                root.entry = upload.mergeInto !== undefined ? upload.merged : undefined;
                root.merge = upload.mergeInto !== undefined;
                root.tried = !!job.there;
                job.reading = false;
                job.root = root;
                job.files = found;
                job.size = found.reduce((size, step) => size + step.file.size, 0);
                job.skipped = skipped.count;

                if (!job.cancelled) {
                    requeue(job);
                }

                show(job);
                pump();
                notify();
            },
            (error: unknown) => {
                job.reading = false;
                job.failures += 1;
                job.error = messageOf(error);
                show(job);
                notify();
            },
        );
    };

    // Puts a new upload at the end of the queue.
    const enqueue = (job: Omit<Job, "item">, item: UploadItem) => {
        const added: Job = { ...job, item };

        jobs.set(item.id, added);
        items = [...items, item];

        return added;
    };

    const blank = () => ({
        reading: false,
        files: [],
        ready: [],
        next: 0,
        running: new Map(),
        started: false,
        cancelled: false,
        failures: 0,
        failedFiles: 0,
        doneFiles: 0,
        doneBytes: 0,
        size: 0,
        skipped: 0,
        listed: [],
        unlisted: 0,
    });

    // Calls off what's under way on a folder upload's folder, or on those in it, as the ids it was asked
    // with may mean nothing now. Files being sent are left to end.
    const callOff = (job: Job, folder: FolderStep) => {
        const controller = job.running.get(folder);

        if (controller) {
            controller.abort();
            job.running.delete(folder);
            active -= 1;
            folder.state = "waiting";
        }

        folder.folders.forEach((child) => callOff(job, child));
    };

    // An upload that reached the adapter may have made the file or folder by the time it's aborted,
    // so the folder it was going into is listed again. What was under way is waiting again, to be
    // tried again.
    const stop = (job: Job) => {
        job.running.forEach((controller, step) => {
            controller.abort();
            step.state = "waiting";

            if (step.kind === "file") {
                step.progress = undefined;
            }

            changed(job.item.adapter, [targetOf(job, step)]);
        });
        active -= job.running.size;
        job.running.clear();
        job.ready = [];
        job.next = 0;
        job.cancelled = true;
        show(job);
    };

    return {
        /** Every upload in the queue, in the order added, ended ones included until `clear`. */
        getItems: () => items,

        subscribe: (listener: () => void) => {
            listeners.add(listener);

            return () => {
                listeners.delete(listener);
            };
        },

        /**
         * Queues files to be uploaded into `folder` through `adapter`, which takes uploads, and
         * returns the ids of their uploads, in the order of `files`. `values`, what a media
         * manager's library's upload form held, goes to the adapter with each of them.
         */
        add(
            adapter: FileAdapter,
            folder: FolderRef,
            files: File[],
            conflict: ConflictPolicy,
            values?: Readonly<Record<string, unknown>>,
        ) {
            if (files.length === 0) {
                return [];
            }

            const ids = files.map((file) => {
                const step: FileStep = { kind: "file", file, state: "waiting" };
                const id = nextId++;

                enqueue(
                    { ...blank(), files: [step], ready: [step], size: file.size },
                    { kind: "file", id, file, adapter, folder, conflict, values, status: "queued" },
                );

                return id;
            });

            pump();
            notify();

            return ids;
        },

        /**
         * Queues a file to be put in `entry`'s place through `adapter`, which replaces files, as an
         * upload of its own, shown, cancelled and tried again as any is, and returns its id. `folder`
         * is the one the entry is in, listed again as it ends. `values`, what a media manager's
         * library's upload form held, goes to the adapter with it.
         */
        replace(
            adapter: FileAdapter,
            folder: FolderRef,
            entry: FileEntry,
            file: File,
            values?: Readonly<Record<string, unknown>>,
        ) {
            const step: FileStep = { kind: "file", file, state: "waiting", replaces: entry };
            const id = nextId++;

            enqueue(
                { ...blank(), files: [step], ready: [step], size: file.size },
                {
                    kind: "file",
                    id,
                    file,
                    adapter,
                    folder,
                    conflict: "replace",
                    values,
                    status: "queued",
                    replaces: entry,
                },
            );
            pump();
            notify();

            return id;
        },

        /**
         * Queues a file to be sent into a part of an asset through `adapter`, which takes them
         * (`uploadPart`), as an upload of its own, shown, cancelled and tried again as any is, and
         * returns its id. `folder` is the one the asset is in, listed again as it ends. `values`, what
         * the part's upload form held, goes to the adapter with it.
         */
        uploadPart(
            adapter: FileAdapter,
            folder: FolderRef,
            target: UploadPartTarget,
            file: File,
            values?: Readonly<Record<string, unknown>>,
        ) {
            const step: FileStep = { kind: "file", file, state: "waiting", partOf: target };
            const id = nextId++;

            enqueue(
                { ...blank(), files: [step], ready: [step], size: file.size },
                {
                    kind: "file",
                    id,
                    file,
                    adapter,
                    folder,
                    conflict: "keepBoth",
                    values,
                    status: "queued",
                    partOf: target,
                },
            );
            pump();
            notify();

            return id;
        },

        /**
         * Queues folders to be uploaded into `folder` through `adapter`, which takes uploads and
         * makes folders, or `options.makeFolder` makes them, each with everything in it, read first.
         * Files `options.accepts` refuses are left out, and so are folders that held nothing else.
         * With "replace", a folder merged into gets the files with names it has already in their
         * place, and folders merged into theirs, while a file and a folder sharing a name are kept
         * both, as is what shares a name with a file or folder whose permissions refuse writing.
         * `options.values` goes to the adapter with every file. Returns the ids of their uploads, in
         * the order of `folders`.
         */
        addFolders(
            adapter: FileAdapter,
            folder: FolderRef,
            folders: FolderUpload[],
            conflict: ConflictPolicy,
            { accepts, values, makeFolder, folderEntry }: FolderUploadOptions = {},
        ) {
            if (folders.length === 0) {
                return [];
            }

            const ids = folders.map((upload) => {
                const id = nextId++;
                const job = enqueue(
                    { ...blank(), upload, accepts, makeFolder, folderEntry },
                    {
                        kind: "folder",
                        id,
                        adapter,
                        folder,
                        conflict,
                        values,
                        status: "uploading",
                        name: upload.name,
                        size: 0,
                        done: 0,
                        failed: 0,
                        skipped: 0,
                        failures: [],
                        moreFailures: 0,
                    },
                );

                read(job);
                show(job);

                return id;
            });

            pump();
            notify();

            return ids;
        },

        /** Cancels an upload that is waiting or under way. */
        cancel(id: number) {
            const job = jobs.get(id);

            if (job && isActive(job.item)) {
                stop(job);
                pump();
                notify();
            }
        },

        cancelAll() {
            const stopped = [...jobs.values()].filter((job) => isActive(job.item));

            if (stopped.length > 0) {
                stopped.forEach(stop);
                notify();
            }
        },

        /**
         * Queues a failed or cancelled upload again, what of it hadn't been done: a folder's
         * folders made already and files sent already aren't made or sent again.
         */
        retry(id: number) {
            const job = jobs.get(id);

            if (!job || (job.item.status !== "failed" && job.item.status !== "cancelled")) {
                return;
            }

            job.cancelled = false;
            job.started = false;
            job.failures = 0;
            job.failedFiles = 0;
            job.error = undefined;
            job.listed = [];
            job.unlisted = 0;

            if (job.upload && !job.root) {
                // Still being read, once cancelled, or it failed to be.
                if (!job.reading) {
                    read(job);
                }
            } else {
                resetFailed(job);
                requeue(job);
            }

            show(job);
            pump();
            notify();
        },

        /**
         * Follows entries a move through `adapter` took into `into`, by the ids they had, each with
         * what it is now when the adapter said, so what's still to be sent, or tried again, goes to
         * them rather than to ids that may mean nothing: the asset a file is put in place of or sent
         * into a part of, the folder uploads go into, the one made of a folder uploaded, and those in
         * it. What's in a folder whose id changed may have other ids too, so the folders made there are
         * found again by name before anything more goes in them, and what a file became there isn't
         * known any more. Files under way are left to end.
         * Without `into`, they stayed in their folder, as renamed; `into.entry` is that folder's, when
         * the host has it, as for `addFolders`. `through` serves where they are now, when it's another
         * adapter, as a file manager's section may have, whose ids are never those of `adapter`.
         */
        follow(
            adapter: FileAdapter,
            moved: ReadonlyMap<string, FileEntry | undefined>,
            into?: { folder: FolderRef; entry?: FileEntry },
            through: FileAdapter = adapter,
        ) {
            const renumbered = (id: string, now: FileEntry) => now.id !== id || through !== adapter;
            let followed = false;

            // A folder of a folder uploaded that was moved or renamed, itself or one in it, which is found
            // in another adapter only with the whole upload. Returns whether ids changed under it.
            const followStep = (job: Job, folder: FolderStep): boolean => {
                const now = folder.id === undefined ? undefined : moved.get(folder.id);

                if (folder.id === undefined || !now || (folder.parent && through !== adapter)) {
                    return folder.folders.map((child) => followStep(job, child)).some(Boolean);
                }

                const changed = renumbered(folder.id, now);

                if (changed) {
                    callOff(job, folder);
                    folder.folders.forEach(findAgain);
                }

                followed = true;
                folder.id = now.id;
                folder.entry = now;

                return changed;
            };

            jobs.forEach((job) => {
                if (job.item.adapter !== adapter) {
                    return;
                }

                const active = isActive(job.item);
                const { root } = job;
                const file = job.upload ? undefined : job.files.at(0);
                const asset = file?.replaces ?? file?.partOf?.entry;
                const assetNow = asset && moved.get(asset.id);
                const sentNow = file?.result && !file.lost ? moved.get(file.result.entry.id) : undefined;
                const madeId = root ? root.id : job.upload?.mergeInto;
                const madeNow = madeId === undefined ? undefined : moved.get(madeId);
                const holder = job.item.folder;
                const holderNow = moved.get(holder.id);
                const before = root?.entry ?? job.upload?.merged;
                let again = root ? followStep(job, root) : false;

                if (file && assetNow) {
                    file.replaces &&= assetNow;
                    file.partOf &&= { ...file.partOf, entry: assetNow };
                }

                if (file?.result && sentNow) {
                    // Where the adapter said it was isn't where it is now.
                    file.result = { ...file.result, entry: sentNow, trail: into ? undefined : file.result.trail };
                }

                if (job.upload && madeNow) {
                    job.upload = {
                        ...job.upload,
                        name: before && before.name !== madeNow.name ? madeNow.name : job.upload.name,
                        ...(job.upload.mergeInto === undefined ? {} : { mergeInto: madeNow.id, merged: madeNow }),
                    };
                }

                if (assetNow || madeNow || sentNow) {
                    job.item = { ...job.item, adapter: through, folder: into?.folder ?? holder };

                    if (into) {
                        job.folderEntry = into.entry;
                    }
                } else if (holderNow) {
                    if (renumbered(holder.id, holderNow)) {
                        const at = file?.result?.trail?.at(-1);

                        // One the adapter said is in another folder keeps its id there.
                        if (file && (file.result || file.state === "running") && (!at || at.id === holder.id)) {
                            file.lost = true;
                        }

                        if (root) {
                            callOff(job, root);
                            findAgain(root);
                            again = true;
                        } else if (job.upload && job.upload.mergeInto !== undefined) {
                            job.upload = { ...job.upload, mergeInto: undefined, merged: undefined };
                            job.there = true;
                        }
                    }

                    job.item = {
                        ...job.item,
                        adapter: through,
                        folder: { id: holderNow.id, name: holderNow.name },
                    };
                    job.folderEntry = holderNow;
                } else if (!again) {
                    return;
                }

                followed = true;

                // What waited was readied for the folders as they were.
                if (again && active) {
                    requeue(job);
                }

                show(job);
            });

            if (followed) {
                pump();
                notify();
            }
        },

        /**
         * Has an upload go by other rules from now on, as a move took what it goes into to another
         * section or library: the files it takes, and how a folder's folders are made. Files of a
         * folder already sent stay, and those it takes no more are left out.
         */
        changeRules(id: number, { accepts, refusal, makeFolder }: UploadRules) {
            const job = jobs.get(id);

            if (job) {
                job.accepts = accepts;
                job.refusal = refusal;
                job.makeFolder = makeFolder;
            }
        },

        /**
         * Sets how many calls to the adapter run at once, `MAX_ACTIVE` when omitted. A higher count
         * starts those waiting at once; a lower one lets those under way finish.
         */
        setMaxActive(count = MAX_ACTIVE) {
            maxActive = count;
            pump();
            notify();
        },

        /** Forgets every upload that has ended, leaving those waiting or under way. */
        clear() {
            const kept = items.filter(isActive);

            if (kept.length !== items.length) {
                items.forEach((item) => !isActive(item) && jobs.delete(item.id));
                items = kept;
                notify();
            }
        },

        /**
         * Cancels every upload, e.g. on unmount, and stops reporting folders. The queue can still
         * be used afterwards.
         */
        abortAll() {
            window.clearTimeout(timer);
            timer = undefined;
            due.clear();
            jobs.forEach((job) => {
                if (isActive(job.item)) {
                    job.running.forEach((controller) => controller.abort());
                    job.running.forEach((_, step) => {
                        step.state = "waiting";
                    });
                    active -= job.running.size;
                    job.running.clear();
                    job.ready = [];
                    job.next = 0;
                    job.cancelled = true;
                    show(job);
                }
            });
            notify();
        },
    };
};

export type UploadQueue = ReturnType<typeof createUploadQueue>;
