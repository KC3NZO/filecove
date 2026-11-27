import { useLayoutEffect, useRef, useState } from "react";

import { useLocale } from "../../hooks/use-locale";
import { fmClasses } from "../../styles/classes";
import { isolate } from "../../utils/bidi";
import { cx } from "../../utils/cx";
import Button from "../ui/button";
import Chip from "../ui/chip";
import Collapse from "../ui/collapse";
import styles from "./media-filter-chips.module.css";

import type { MediaFilterChip } from "../../types";

interface MediaFilterChipsProps {
    /** The filters set, as the form names them. */
    chips: readonly MediaFilterChip[];
    onRemove: (chip: MediaFilterChip) => void;
    onClear: () => void;
    /** Gives the focus to the header's Filters button, once no chip is left to take it. */
    onEmptied: () => void;
}

const sameChips = (a: readonly MediaFilterChip[], b: readonly MediaFilterChip[]) =>
    a.length === b.length && a.every((chip, index) => chip.key === b[index]?.key && chip.label === b[index]?.label);

/**
 * The filters set, under the header, as chips (`MediaFilterForm.chips`), each a button removing its
 * filter, then Clear all: a row sliding open as the first is set and shut as the last goes, still
 * showing those that were while it does. A chip removed from the keyboard hands the focus to the one
 * now in its place, or the one before, and the last, or Clear all, to the Filters button.
 */
const MediaFilterChips = ({ chips, onRemove, onClear, onEmptied }: MediaFilterChipsProps) => {
    const { text } = useLocale();
    const rowRef = useRef<HTMLDivElement>(null);
    // Those shown, which stay as the row shuts, so it doesn't empty before it has.
    const [shown, setShown] = useState(chips);
    // The place of a chip removed with the focus on it, for the one taking its place to take it.
    const focusAt = useRef<number | null>(null);

    if (chips.length > 0 && !sameChips(shown, chips)) {
        setShown(chips);
    }

    useLayoutEffect(() => {
        const at = focusAt.current;

        if (at === null) {
            return;
        }

        focusAt.current = null;

        const left = rowRef.current?.querySelectorAll<HTMLElement>(`.${fmClasses.chip}`);

        if (chips.length === 0 || !left?.length) {
            onEmptied();
        } else {
            left[Math.min(at, left.length - 1)]?.focus();
        }
    });

    const holdsFocus = () => !!rowRef.current?.contains(document.activeElement);

    const remove = (chip: MediaFilterChip, index: number) => {
        if (holdsFocus()) {
            focusAt.current = index;
        }

        onRemove(chip);
    };

    const clear = () => {
        const focused = holdsFocus();

        onClear();

        if (focused) {
            onEmptied();
        }
    };

    return (
        <Collapse in={chips.length > 0}>
            <div
                ref={rowRef}
                role="group"
                aria-label={text.mediaFiltersApplied}
                className={cx(styles.row, fmClasses.mediaFilterChips)}
            >
                {shown.map((chip, index) => (
                    <Chip
                        key={chip.key}
                        label={<bdi>{chip.label}</bdi>}
                        aria-label={text.mediaRemoveFilter(isolate(chip.label))}
                        className={styles.chip}
                        onRemove={() => remove(chip, index)}
                    />
                ))}
                <Button color="inherit" size="small" className={styles.clear} onClick={clear}>
                    {text.mediaClearFilters}
                </Button>
            </div>
        </Collapse>
    );
};

export default MediaFilterChips;
