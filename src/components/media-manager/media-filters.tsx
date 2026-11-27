import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, FocusEvent, KeyboardEvent, Ref, RefObject } from "react";

import { useForkRef } from "../../hooks/use-fork-ref";
import { useLocale } from "../../hooks/use-locale";
import { fmClasses } from "../../styles/classes";
import { cx } from "../../utils/cx";
import { isRtl } from "../../utils/dom";
import Button from "../ui/button";
import Text from "../ui/text";
import { MediaFormBody } from "./media-form";
import styles from "./media-filters.module.css";

import type { MediaFilterForm, MediaFilterFormParams } from "../../types";

/** The least room kept between the card and the library's edges, as its stylesheet keeps it. */
const EDGE = 8;

interface MediaFiltersProps {
    ref?: Ref<HTMLDivElement>;
    /** Its id, which the header's Filters button controls. */
    id: string;
    form: MediaFilterForm;
    params: MediaFilterFormParams;
    /** How many filters are set, for Clear all. */
    count: number;
    /** Why what's set isn't applied yet: the form's reason, or false for none given; undefined while it is. */
    heldBack: string | false | undefined;
    /** Whether it's folding away, drawn until it has gone, as nothing can reach it any more. */
    leaving: boolean;
    /** The header's Filters button, which it drops from. */
    anchorRef: RefObject<HTMLElement | null>;
    onClear: () => void;
    /** Escape: folds it away, the filters staying set, and gives the focus to the Filters button. */
    onClose: () => void;
    /** The focus leaving it, which folds it away when it goes on to the rest of the library. */
    onBlur: (event: FocusEvent<HTMLDivElement>) => void;
}

/** Where it sits: its end under the Filters button's, kept inside the library, and where it grows from. */
interface Place {
    end: number;
    rtl: boolean;
    originX: number;
}

const samePlace = (a: Place | undefined, b: Place) =>
    !!a && a.end === b.end && a.rtl === b.rtl && a.originX === b.originX;

/**
 * A library's filters in a card dropping from the header's Filters button over the results, as a menu
 * does, so the results stay where they are and change behind it as the filters do: the app's filter
 * form (`MediaSection.filterForm`), drawn as a component of its own as the other forms are, and at its
 * foot, why what's set isn't applied yet, while the form's `ready` holds it, and Clear all while any is
 * set. What's changed applies as the search does, a moment after the last change, so there's nothing
 * to submit, nor a button to fold it away: a press outside does, or Escape, going no further, so an
 * app's dialog around it stays. A non-modal `dialog`, drawn inside the library rather than portaled
 * out of it, so a picker in an app's modal dialog keeps the focus in reach.
 *
 * It sits in the library's panel, its end under the button's, measured from both, as the header's
 * buttons come and go and the library is resized, and grows from under the button.
 */
const MediaFilters = ({
    ref,
    id,
    form,
    params,
    count,
    heldBack,
    leaving,
    anchorRef,
    onClear,
    onClose,
    onBlur,
}: MediaFiltersProps) => {
    const { text } = useLocale();
    const cardRef = useRef<HTMLDivElement>(null);
    const handleRef = useForkRef(ref, cardRef);
    const [place, setPlace] = useState<Place>();

    // Where it goes, from the button's rect and the library's, both of which only refs reach.
    const measure = useCallback(() => {
        const card = cardRef.current;
        const box = card?.offsetParent;
        const anchor = anchorRef.current;

        if (!card || !(box instanceof HTMLElement) || !anchor) {
            return;
        }

        const boxRect = box.getBoundingClientRect();
        const anchorRect = anchor.getBoundingClientRect();
        const rtl = isRtl(card);
        const width = card.offsetWidth;
        const fromEnd = rtl ? anchorRect.left - boxRect.left : boxRect.right - anchorRect.right;
        const end = Math.round(Math.min(Math.max(fromEnd, EDGE), Math.max(EDGE, boxRect.width - width - EDGE)));
        const left = rtl ? boxRect.left + end : boxRect.right - end - width;
        const originX = Math.round(Math.min(Math.max(anchorRect.left + anchorRect.width / 2 - left, 0), width));
        const next = { end, rtl, originX };

        setPlace((current) => (samePlace(current, next) ? current : next));
    }, [anchorRef]);

    // Each time it's drawn, as what moves the button (the search opening, the header's buttons coming
    // and going) comes with a render, and as the library is resized.
    useLayoutEffect(measure);

    useLayoutEffect(() => {
        const box = cardRef.current?.offsetParent;

        if (!(box instanceof HTMLElement)) {
            return;
        }

        const observer = new ResizeObserver(measure);

        observer.observe(box);

        return () => observer.disconnect();
    }, [measure]);

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === "Escape" && !event.defaultPrevented && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.stopPropagation();
            onClose();
        }
    };

    const style: CSSProperties | undefined = place && {
        ...(place.rtl ? { left: place.end } : { right: place.end }),
        transformOrigin: `${place.originX}px 0`,
    };

    return (
        <div
            ref={handleRef}
            id={id}
            role="dialog"
            aria-label={text.mediaFilters}
            tabIndex={-1}
            inert={leaving}
            data-leaving={leaving}
            className={cx(styles.card, fmClasses.mediaFilters)}
            style={style}
            onKeyDown={handleKeyDown}
            onBlur={onBlur}
        >
            <div className={styles.body}>
                <MediaFormBody form={form} params={params} />
            </div>
            {(heldBack !== undefined || count > 0) && (
                <div className={styles.foot}>
                    {heldBack !== undefined && (
                        <Text variant="body2" color="secondary" className={styles.note}>
                            {typeof heldBack === "string" ? heldBack : text.mediaFiltersHeld}
                        </Text>
                    )}
                    {count > 0 && (
                        <Button color="inherit" className={styles.clear} onClick={onClear}>
                            {text.mediaClearFilters}
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
};

export default MediaFilters;
