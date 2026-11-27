import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, Ref } from "react";

import { useForkRef } from "../../hooks/use-fork-ref";
import { useLocale } from "../../hooks/use-locale";
import { fmClasses } from "../../styles/classes";
import { cx } from "../../utils/cx";
import { firstFocusable, keepTabIn } from "../../utils/dom";
import Button from "../ui/button";
import Text from "../ui/text";
import { MediaFormBody } from "./media-form";
import { StepSend } from "./media-step";
import styles from "./media-filters-dialog.module.css";

import type { MediaFilterForm, MediaFilterFormParams } from "../../types";

type Filters = Readonly<Record<string, unknown>>;

interface MediaFiltersDialogProps {
    ref?: Ref<HTMLDivElement>;
    /** Its id, which the header's Filters button controls. */
    id: string;
    form: MediaFilterForm;
    /** What the form is drawn with as it's applied, whose `values` it starts from. */
    params: MediaFilterFormParams;
    /** Nothing set, which Clear all puts it back to. */
    defaults: Filters;
    /** How many are set of what it holds. */
    countOf: (values: Filters) => number;
    /** Whether what it holds can be applied: true, or false, or why not. */
    readinessOf: (values: Filters) => boolean | string;
    /** Whether it's going, drawn until it has gone, as nothing can reach it any more. */
    leaving: boolean;
    /** Apply: what it holds, in place of what the form held. */
    onApply: (values: Filters) => void;
    /** Cancel, Escape or a press around it: the filters as they were. */
    onCancel: () => void;
}

/**
 * A library's filters in a dialog over the whole component (`filtersVariant` `"dialog"`), for a form too
 * big for the card, such as rules of a field, an operator and a value, or one whose half-finished
 * changes shouldn't search: the app's filter form (`MediaSection.filterForm`), drawn as a component of
 * its own as the other forms are, holding its own values from what's applied as it opens, until Apply
 * puts them in place of those, held back while the form's `ready` says no, with why beside it. Clear all
 * clears what it holds, not yet what's applied. Cancel, Escape or a press around it leaves the filters
 * as they were; Escape in a field only leaves the field, as a second cancels what's been changed, and
 * goes no further, so an app's dialog around it stays.
 *
 * Drawn inside the component rather than portaled out, as a picker in an app's own modal dialog would
 * have its focus trapped away from a portal, so it covers the component, not the page: the frame puts
 * the rest of itself out of reach (`inert`) while it shows, and Tab goes round inside it.
 */
const MediaFiltersDialog = ({
    ref,
    id,
    form,
    params,
    defaults,
    countOf,
    readinessOf,
    leaving,
    onApply,
    onCancel,
}: MediaFiltersDialogProps) => {
    const { text } = useLocale();
    const titleId = useId();
    const noteId = useId();
    const dialogRef = useRef<HTMLDivElement>(null);
    const handleRef = useForkRef(ref, dialogRef);
    const bodyRef = useRef<HTMLDivElement>(null);
    const [values, setValues] = useState<Record<string, unknown>>(params.values);
    // Asks its first field to take the focus once Clear all has drawn the form afresh.
    const focusAsked = useRef(false);
    const drawn = useMemo(() => ({ ...params, values, setValues }), [params, values]);
    const count = countOf(values);
    const readiness = readinessOf(values);
    const held = readiness !== true;

    useLayoutEffect(() => {
        if (focusAsked.current && dialogRef.current) {
            focusAsked.current = false;
            firstFocusable(dialogRef.current).focus();
        }
    });

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const dialog = dialogRef.current;

        // What the app's form portals out, such as a select's list, bubbles here too, and is its own.
        if (!dialog || !(event.target instanceof Node) || !dialog.contains(event.target)) {
            return;
        }

        keepTabIn(dialog, event);

        if (event.key === "Escape" && !event.defaultPrevented && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.stopPropagation();

            if (bodyRef.current?.contains(event.target)) {
                dialog.focus();
            } else {
                onCancel();
            }
        }
    };

    return (
        <div className={styles.layer} data-leaving={leaving}>
            <div aria-hidden className={styles.scrim} onClick={leaving ? undefined : onCancel} />
            <div
                ref={handleRef}
                id={id}
                role="dialog"
                aria-labelledby={titleId}
                tabIndex={-1}
                inert={leaving}
                data-leaving={leaving}
                className={cx(styles.dialog, fmClasses.dialog, fmClasses.mediaFiltersDialog)}
                onKeyDown={handleKeyDown}
            >
                <Text id={titleId} component="h2" noWrap className={styles.title}>
                    {text.mediaFilters}
                </Text>
                <div ref={bodyRef} className={styles.body}>
                    <MediaFormBody form={form} params={drawn} />
                </div>
                <div className={styles.foot}>
                    {count > 0 && (
                        <Button
                            color="inherit"
                            className={styles.clear}
                            onClick={() => {
                                setValues(defaults);
                                focusAsked.current = true;
                            }}
                        >
                            {text.mediaClearFilters}
                        </Button>
                    )}
                    {held && (
                        <Text id={noteId} variant="body2" color="secondary" className={styles.note}>
                            <bdi>{typeof readiness === "string" ? readiness : text.mediaFiltersHeld}</bdi>
                        </Text>
                    )}
                    <div className={styles.buttons}>
                        <Button color="inherit" onClick={onCancel}>
                            {text.cancel}
                        </Button>
                        <StepSend held={held} describedBy={held ? noteId : undefined} onClick={() => onApply(values)}>
                            {text.mediaApplyFilters}
                        </StepSend>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default MediaFiltersDialog;
