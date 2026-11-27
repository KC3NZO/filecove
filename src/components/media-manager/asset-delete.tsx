import { useEffect, useId, useRef, useState } from "react";

import { useFormSend } from "../../hooks/use-form-send";
import { useLocale } from "../../hooks/use-locale";
import { isolate } from "../../utils/bidi";
import Button from "../ui/button";
import Text from "../ui/text";
import styles from "./asset-delete.module.css";
import { FormFailure } from "./media-form";

import type { FileAdapter, FileEntry } from "../../types";

interface AssetDeleteProps {
    /**
     * What's deleted, one folder's entries after another, as the adapter takes entries sharing one: the
     * asset or group shown, or what's selected, which a search may have found in several groups.
     */
    groups: readonly (readonly FileEntry[])[];
    adapter: FileAdapter;
    /** Where it is: under the asset view's header, or at the library's foot, in the selection bar's place. */
    placement?: "top" | "bottom";
    /** Closes it, asking nothing of the backend, or stopping what was asked. */
    onCancel: () => void;
    /**
     * Told what went each time some did: everything asked, `done`, or what the adapter reported gone
     * before it refused the rest (`DeleteOptions.onEntryDone`), which stays to try again.
     */
    onDeleted: (entries: FileEntry[], done: boolean) => void;
    /** Left while the backend was being asked, which may have deleted some of it by then. */
    onLeft: () => void;
}

/** How many of those left are named when a delete is refused partway; the rest are counted. */
const NAMED_LEFT = 3;

/**
 * Asks before deleting the asset or group shown, or what's selected, in the view or the library rather
 * than in a dialog of its own, as a picker is often in the app's own dialog already. Cancel takes the
 * focus as it opens, as deleting can't be undone, and Escape cancels. It stays until the adapter's
 * `delete` answers, to say why when it's refused, naming those left when some went first, and then asks
 * about only those.
 */
const AssetDelete = ({ groups, adapter, placement = "top", onCancel, onDeleted, onLeft }: AssetDeleteProps) => {
    const { text } = useLocale();
    const titleId = useId();
    const warningId = useId();
    const cancelRef = useRef<HTMLButtonElement>(null);
    // What's gone so far, so trying again asks only about the rest, whatever the host shows of it yet.
    const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set());
    const left = groups.map((group) => group.filter((entry) => !gone.has(entry.id))).filter((group) => group.length > 0);
    const entries = left.flat();
    const { sending, failure, send } = useFormSend(text.deleteFailed(entries.length));
    const sendingRef = useRef(false);
    const callbacks = useRef({ onLeft, onDeleted });

    useEffect(() => cancelRef.current?.focus(), []);

    useEffect(() => {
        sendingRef.current = sending;
        callbacks.current = { onLeft, onDeleted };
    });

    // Going away stops what was asked (`useFormSend`), but the backend may have done it by then.
    useEffect(
        () => () => {
            if (sendingRef.current) {
                callbacks.current.onLeft();
            }
        },
        [],
    );

    // One folder's entries after another, each call told what's gone of it; refused, what went before is
    // told first, and the rest stay.
    const remove = async (signal: AbortSignal) => {
        const went: FileEntry[] = [];
        const keep = () => {
            if (went.length > 0 && !signal.aborted) {
                setGone((previous) => new Set([...previous, ...went.map(({ id }) => id)]));
                callbacks.current.onDeleted([...went], false);
            }
        };

        for (const group of left) {
            const reported = new Set<string>();

            try {
                await adapter.delete?.([...group], {
                    signal,
                    onEntryDone: (entry) => {
                        if (!reported.has(entry.id)) {
                            reported.add(entry.id);
                            went.push(entry);
                        }
                    },
                });
            } catch (error) {
                keep();

                throw error;
            }

            went.push(...group.filter(({ id }) => !reported.has(id)));
        }

        return went;
    };

    const asked = entries.length > 0 ? entries : groups.flat();
    const name = asked.length > 0 ? isolate(asked[0].name) : "";
    // Named once some went before the backend refused the rest.
    const notDeleted =
        failure && gone.size > 0 && entries.length > 0
            ? text.mediaNotDeleted(
                  entries.slice(0, NAMED_LEFT).map((entry) => isolate(entry.name)),
                  entries.length,
              )
            : undefined;

    return (
        <div
            role="group"
            aria-labelledby={titleId}
            aria-describedby={warningId}
            aria-busy={sending}
            data-placement={placement}
            className={styles.root}
            onKeyDown={(event) => {
                if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    onCancel();
                }
            }}
        >
            <div className={styles.text}>
                <Text id={titleId} className={styles.title}>
                    {text.deleteTitle(asked.length, name)}
                </Text>
                <Text id={warningId} className={styles.warning}>
                    {text.mediaDeleteWarning(
                        asked.length,
                        asked.some((entry) => entry.kind === "folder"),
                    )}
                </Text>
                {failure && <FormFailure message={failure} detail={notDeleted} />}
            </div>
            <div className={styles.buttons}>
                <Button ref={cancelRef} color="inherit" onClick={onCancel}>
                    {text.cancel}
                </Button>
                <Button
                    variant="contained"
                    color="error"
                    disableElevation
                    aria-disabled={sending}
                    onClick={
                        sending
                            ? undefined
                            : () => {
                                  let went: FileEntry[] = [];

                                  send(
                                      async (signal) => {
                                          went = await remove(signal);
                                      },
                                      () => {
                                          sendingRef.current = false;
                                          callbacks.current.onDeleted(went, true);
                                      },
                                  );
                              }
                    }
                >
                    {text.delete}
                </Button>
            </div>
        </div>
    );
};

export default AssetDelete;
