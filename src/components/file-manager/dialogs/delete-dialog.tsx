import { useContext, useEffect, useRef, useState } from "react";

import { DirectionContext } from "../../../contexts/direction-context";
import { MovingContext } from "../../../contexts/moving-context";
import { useData } from "../../../hooks/use-folder";
import { useLocale } from "../../../hooks/use-locale";
import { listingOf } from "../../../store/folder-store";
import { isolate } from "../../../utils/bidi";
import { groupedEntries } from "../../../utils/groups";
import { folderOf } from "../../../utils/navigation";
import { movingThrough } from "../../../utils/transfer";
import Button from "../../ui/button";
import Dialog, { DialogActions, DialogContent, DialogTitle } from "../../ui/dialog";
import Text from "../../ui/text";
import { fmClasses } from "../../../styles/classes";
import styles from "./delete-dialog.module.css";

import type { EntryGroup, FileAdapter, FileEntry } from "../../../types";

/** Entries of one folder to delete, with the adapter serving its section. */
export interface DeleteGroup extends EntryGroup {
    /** The section's adapter, already known to support deleting. */
    adapter: FileAdapter;
}

export interface DeleteRequest {
    /** The entries by the folder they're in: one, or several for a search's results, of one section or more. */
    groups: DeleteGroup[];
    /** Set when they're the copies a copy made, which undoing it deletes, as the dialog then says. */
    undoesCopy?: boolean;
    /**
     * Set to empty the trash, its root being the one group's folder: what it lists is read afresh
     * as the user confirms, and deleted, whatever `entries` held when the dialog opened.
     */
    emptiesTrash?: boolean;
}

export interface DeleteDialogState {
    /** False while the dialog plays its closing transition; the rest is kept so it doesn't empty mid-fade. */
    open: boolean;
    /** Counts requests, so each one starts afresh. */
    id: number;
    request: DeleteRequest;
}

interface DeleteDialogProps {
    open: boolean;
    request: DeleteRequest;
    onClose: () => void;
    /**
     * Called whenever the adapter may have changed folders, done, failed or cancelled, with their
     * ids, to list them again wherever they're shown.
     */
    onChanged: (adapter: FileAdapter, folderIds: string[]) => void;
    /**
     * Called once the adapter has deleted the entries, or as the dialog closes when it had deleted
     * some folders' before failing, with only those.
     */
    onDone: (request: DeleteRequest) => void;
}

/**
 * Asks to confirm deleting entries, then has the adapter delete them, a folder's at a time, as it
 * takes entries sharing a folder, each through its own section's adapter. Deleting can't be undone,
 * so nothing is deleted without asking, not even the copies undoing a copy deletes, nor what's in
 * the trash as it's emptied. Anything the adapter rejects with is shown in the dialog, which stays
 * open to try again, with only the entries not yet deleted: the folders' not reached, and of the one it
 * stopped at, those the adapter didn't report gone (`DeleteOptions.onEntryDone`).
 */
const DeleteDialog = ({ open, request, onClose, onChanged, onDone }: DeleteDialogProps) => {
    const { groups: asked, emptiesTrash } = request;
    const { text } = useLocale();
    const dir = useContext(DirectionContext);
    const { store } = useData();
    const moving = useContext(MovingContext);
    // Emptying the trash deletes what it lists as the user confirms.
    const [groups, setGroups] = useState(asked);
    const entries = groupedEntries(groups);

    const [pending, setPending] = useState(false);
    const [failure, setFailure] = useState<string | null>(null);
    const controller = useRef<AbortController | null>(null);
    const confirmRef = useRef<HTMLButtonElement>(null);
    // The entries deleted so far, by their adapter's ids, as each is reported or its folder's call
    // resolves, so a delete refused partway leaves only the rest to try again.
    const gone = useRef(new Map<FileAdapter, Set<string>>());
    const isGone = (adapter: FileAdapter, entry: FileEntry) => !!gone.current.get(adapter)?.has(entry.id);
    // The groups as far as they went.
    const goneOf = (given: DeleteGroup[]) =>
        given
            .map((group) => ({ ...group, entries: group.entries.filter((entry) => isGone(group.adapter, entry)) }))
            .filter((group) => group.entries.length > 0);
    const leftOf = (given: DeleteGroup[]) =>
        given.flatMap((group) => group.entries.filter((entry) => !isGone(group.adapter, entry)));
    const left = leftOf(groups);

    useEffect(() => () => controller.current?.abort(), []);

    // Each adapter's folders, listed again together.
    const refresh = () =>
        new Set(groups.map((group) => group.adapter)).forEach((served) =>
            onChanged(
                served,
                groups
                    .filter((group) => group.adapter === served)
                    .map((group) => folderOf(group.section, group.trail).id),
            ),
        );

    // Cancelling can't bring back what the backend has already deleted, so the folders are listed
    // again, and what was deleted before a failure is done with.
    const close = () => {
        if (controller.current) {
            controller.current.abort();
            controller.current = null;
            refresh();
        }

        const went = goneOf(groups);

        if (went.length > 0) {
            onDone({ ...request, groups: went });
        } else {
            onClose();
        }
    };

    // The trash's listing as it is now, so nothing moved there since the dialog opened is left, and
    // nothing restored meanwhile is deleted, nor what's being restored as the user confirms, which
    // stays in the trash should the restore fail.
    const listTrash = async (signal: AbortSignal) => {
        const [trash] = asked;
        const listed = await listingOf(store, trash.section.id, trash.adapter, trash.section.rootId, true, signal);
        const held = movingThrough(moving, trash.adapter);
        const now = [{ ...trash, entries: listed.filter((entry) => !held.has(entry.id)) }];

        if (!signal.aborted) {
            setGroups(now);
        }

        return now;
    };

    const confirm = () => {
        if (pending) {
            return;
        }

        const current = new AbortController();

        controller.current = current;
        setPending(true);
        setFailure(null);

        // One folder's entries after another, leaving out those deleted before a failure. Wrapped so
        // an adapter that throws synchronously still ends up as a failure.
        const deleteGroups = async () => {
            const given = emptiesTrash ? await listTrash(current.signal) : groups;

            for (const group of given) {
                const { adapter } = group;
                const done = gone.current.get(adapter) ?? new Set<string>();
                const rest = group.entries.filter((entry) => !done.has(entry.id));

                if (current.signal.aborted) {
                    return given;
                }

                if (rest.length === 0) {
                    continue;
                }

                if (!adapter.delete) {
                    throw new Error("Not supported here.");
                }

                gone.current.set(adapter, done);
                // What the backend reports gone is, even after a cancel, as it can't be brought back.
                await adapter.delete(rest, { signal: current.signal, onEntryDone: (entry) => done.add(entry.id) });

                if (!current.signal.aborted) {
                    rest.forEach((entry) => done.add(entry.id));
                }
            }

            return given;
        };

        Promise.resolve()
            .then(deleteGroups)
            .then(
                (given) => {
                    if (!current.signal.aborted) {
                        controller.current = null;
                        refresh();
                        onDone({ ...request, groups: given });
                    }
                },
                (error: unknown) => {
                    if (!current.signal.aborted) {
                        controller.current = null;
                        // Some of the entries may be gone even so.
                        refresh();
                        setPending(false);
                        setFailure(
                            error instanceof Error && error.message
                                ? isolate(error.message)
                                : emptiesTrash
                                  ? text.emptyTrashFailed
                                  : text.deleteFailed(leftOf(groups).length),
                        );
                    }
                },
            );
    };

    const [first] = asked;
    let title: string;
    let warning: string;

    if (emptiesTrash) {
        title = text.emptyTrashTitle;
        warning = text.emptyTrashWarning;
    } else if (request.undoesCopy) {
        title = text.undoCopyTitle(entries.length, isolate(entries[0].name));
        warning = text.undoCopyWarning(entries.length, isolate(folderOf(first.section, first.trail).name));
    } else {
        // What's still to delete, once some went before a failure.
        const asking = left.length > 0 ? left : entries;

        title = text.deleteTitle(asking.length, isolate(asking[0].name));
        warning = text.deleteWarning(asking.length, asking.some((entry) => entry.kind === "folder"));
    }

    return (
        <Dialog
            dir={dir}
            open={open}
            fullWidth
            maxWidth="xs"
            className={fmClasses.deleteDialog}
            onClose={close}
            // Delete is focused once the dialog has faded in, so Enter confirms and Escape cancels.
            // The context menu hands focus back to where it was opened from as it closes, which
            // would win over anything sooner.
            onEntered={() => confirmRef.current?.focus()}
        >
            <DialogTitle>{title}</DialogTitle>
            <DialogContent className={styles.content}>
                <Text variant="body2" color="secondary">
                    {warning}
                </Text>
                {failure && (
                    <Text variant="body2" color="error">
                        {failure}
                    </Text>
                )}
            </DialogContent>
            <DialogActions>
                <Button color="inherit" onClick={close}>
                    {text.cancel}
                </Button>
                <Button ref={confirmRef} variant="contained" color="error" loading={pending} onClick={confirm}>
                    {emptiesTrash ? text.emptyTrash : text.delete}
                </Button>
            </DialogActions>
        </Dialog>
    );
};

export default DeleteDialog;
