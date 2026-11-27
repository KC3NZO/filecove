import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FocusEvent, RefObject, SetStateAction } from "react";

import { firstFocusable } from "../utils/dom";
import { NO_ERRORS } from "../utils/field-errors";
import { isEmptyValue } from "../utils/property-value";

import type {
    FileAdapter,
    FileEntry,
    MediaFilterChip,
    MediaFilterForm,
    MediaFilterFormParams,
    MediaSection,
} from "../types";

type Filters = Readonly<Record<string, unknown>>;

const NO_FILTERS: Filters = Object.freeze({});

const NO_CHIPS: readonly MediaFilterChip[] = Object.freeze([]);

/** How long the card takes to fold away, after which it goes: its stylesheet's `lift`, and a little more. */
const LEAVE_AFTER = 200;

/** What's applied, and the form it was applied for, so another form starts from its own defaults. */
interface Applied {
    form: MediaFilterForm | null;
    values: Filters;
}

/**
 * Whether two values of a filter form are the same: an empty text or list is no value, as `undefined`
 * is, and anything else is compared as plain data, as a form's values are.
 */
const sameFilter = (a: unknown, b: unknown) =>
    (isEmptyValue(a) && isEmptyValue(b)) || a === b || JSON.stringify(a) === JSON.stringify(b);

/** How many fields hold something other than their defaults, `MediaFilterForm.count`'s default. */
const changedFields = (values: Filters, defaults: Filters) =>
    [...new Set([...Object.keys(values), ...Object.keys(defaults)])].filter(
        (key) => !sameFilter(values[key], defaults[key]),
    ).length;

interface LevelFiltersOptions {
    section: MediaSection | undefined;
    adapter: FileAdapter;
    /** The group open, `null` at the library's root. */
    group: FileEntry | null;
    /** What the search holds of them, as the user set them; the form's defaults while undefined. */
    values: Filters | undefined;
    /** Changes what the search holds of them, from what it holds now, opening the search if it's closed. */
    setValues: (update: (current: Filters | undefined) => Filters | undefined) => void;
}

/**
 * A media library's filters at the level open, the media manager's and the picker's: its filter form
 * (`MediaSection.filterForm`), only where the adapter has `search`, which applies them; what it holds,
 * kept in the search (`MediaSearch.filters`), its defaults while nothing's set; and what's applied,
 * which is what it holds while its `ready` says so, and what was applied before meanwhile, so a range
 * with one end typed doesn't search for half of it. `filters` goes to the adapter's `search`, and
 * `filtered`, whether any is applied, searches with nothing typed; `key` is what's applied as text,
 * empty while nothing is, for saying a new count of what was found.
 */
export const useLevelFilters = ({ section, adapter, group, values, setValues }: LevelFiltersOptions) => {
    const form: MediaFilterForm | null = useMemo(
        () => (section && adapter.search ? (section.filterForm?.(group) ?? null) : null),
        [section, adapter, group],
    );
    const defaults = (form?.defaults as Filters | undefined) ?? NO_FILTERS;
    const held = values ?? defaults;

    // What the form is drawn with, without what changes it, for its own functions.
    const stateOf = useCallback(
        (of: Filters) => (section ? { values: of, section, adapter, errors: NO_ERRORS, index: 0, group } : null),
        [section, adapter, group],
    );

    const countOf = (of: Filters) => {
        const state = stateOf(of);

        return form && state
            ? Math.max(0, form.count?.(state) ?? form.chips?.(state).length ?? changedFields(of, defaults))
            : 0;
    };

    // Whether a form holding these can apply them: true, or false, or why not.
    const readinessOf = (of: Filters) => {
        const state = stateOf(of);

        return form && state ? (form.ready?.(state) ?? true) : true;
    };

    const heldState = stateOf(held);
    const chips = form?.chips && heldState ? form.chips(heldState) : NO_CHIPS;
    const readiness = readinessOf(held);
    const ready = readiness === true;
    // Typed here, as `false` in the returned object would widen to `boolean`.
    const heldBack: string | false | undefined = ready ? undefined : typeof readiness === "string" ? readiness : false;

    // What's applied follows what's held while the form's ready, and starts over with another form.
    const [applied, setApplied] = useState<Applied>({ form, values: ready ? held : defaults });
    const next: Applied =
        applied.form !== form
            ? { form, values: ready ? held : defaults }
            : ready && applied.values !== held
              ? { form, values: held }
              : applied;

    if (next !== applied) {
        setApplied(next);
    }

    const appliedCount = countOf(next.values);

    const setHeld = useCallback(
        (update: SetStateAction<Filters>) =>
            setValues((current) => (typeof update === "function" ? update(current ?? defaults) : update)),
        [setValues, defaults],
    );

    const params = useMemo<MediaFilterFormParams | null>(
        () =>
            section
                ? { values: held, setValues: setHeld, section, adapter, errors: NO_ERRORS, index: 0, group }
                : null,
        [held, setHeld, section, adapter, group],
    );

    const clear = useCallback(() => setValues(() => undefined), [setValues]);

    const replace = useCallback((next: Filters) => setValues(() => next), [setValues]);

    const removeChip = useCallback(
        (chip: MediaFilterChip) => setValues((current) => chip.remove(current ?? defaults)),
        [setValues, defaults],
    );

    return {
        /** The form at the level open, or null where there's none, or no `search` to apply it. */
        form,
        /** What it's drawn with. */
        params,
        /** How many are set, as the form holds them now. */
        count: countOf(held),
        /** Nothing set, as the form's `defaults` say it. */
        defaults,
        /** How many a form holding these would have set, for the dialog's own values. */
        countOf,
        /** Whether a form holding these can apply them, as its `ready` says, for the dialog's own values. */
        readinessOf,
        /** Those set, as the form names them, none where it names none (`MediaFilterForm.chips`). */
        chips,
        /** Whether the form names those set, for the row of chips. */
        names: !!form?.chips,
        /** Why what's held isn't applied yet: the form's reason, or false for none given; undefined while it is. */
        heldBack,
        /** What goes to the adapter's `search`, while there's a form. */
        filters: form ? next.values : undefined,
        /** Whether any filter is applied, which searches with nothing typed. */
        filtered: appliedCount > 0,
        /** What's applied as text, empty while nothing is. */
        key: appliedCount > 0 ? JSON.stringify(next.values) : "",
        /** Puts every filter back to its defaults. */
        clear,
        /** Puts these in place of what the form holds, as the dialog's Apply does. */
        replace,
        /** Takes one filter away, as its chip says. */
        removeChip,
    };
};

interface FiltersPanelOptions {
    /** The level's filters, as `useLevelFilters` has them. */
    filters: ReturnType<typeof useLevelFilters>;
    /** The level open, which the card is drawn for, and goes with. */
    levelKey: string;
    /** What's typed in the search. */
    query: string;
    /** Whether the search field shows, which folding them away leaves open. */
    fieldOpen: boolean;
    /**
     * Whether they show in a dialog over the frame, the rest of it out of reach, what's changed
     * applying only with its Apply, rather than in a card over the results.
     */
    modal: boolean;
    /** The frame, a press anywhere else in which folds the card away. */
    frameRef: RefObject<HTMLElement | null>;
    /** Closes the search, filters and all, the focus left where it is. */
    stopSearching: () => void;
}

/**
 * The card of a library's filters, dropping from the header's Filters button over the results, the
 * media manager's and the picker's: shown at the level it was opened at, the search's field left as
 * it was, as the chips under the header say what narrows the results, and the field showing behind
 * the card would only fold it away as it's pressed. What's changed in it opens the search for it
 * (`setFilters`), without the field. The button shows the card and puts the focus in its first field.
 * Pressed again, or Escape in the card, folds it away, the focus going back to the button; a press
 * anywhere else in the frame, or the focus moving there, folds it away too, leaving the focus where
 * it went, as a menu does, while what portals out of the frame, an app's own popup in its form or its
 * dialog, keeps it. Folded away with nothing set, nothing typed and the field closed, the search ends
 * with it, as what's left of it is nothing. Clear all in the card puts the focus back in its first
 * field. Folding away, the card stays drawn for its animation (`leaving`).
 *
 * With `modal`, the same opens a dialog over the frame instead, the rest of the frame inert meanwhile,
 * so nothing outside it folds it away. It holds what's changed in it until its Apply (`apply`), which
 * puts it in place of what the form held, opening the search for them if any is set, without the
 * field; Cancel, Escape or a press around it (`close`) leaves the filters as they were. Both give the
 * focus back to the Filters button once the frame isn't inert. Each opening is a `session` of its own,
 * so what was changed and cancelled isn't there the next time.
 */
export const useFiltersPanel = ({
    filters,
    levelKey,
    query,
    fieldOpen,
    modal,
    frameRef,
    stopSearching,
}: FiltersPanelOptions) => {
    // The level it was asked for at, so going to another, by any route, leaves it closed there.
    const [askedAt, setAskedAt] = useState<string | null>(null);
    // Each opening, so a dialog starts from what's applied rather than what was cancelled.
    const [session, setSession] = useState(0);
    // The level the card is drawn for, while it shows or folds away; null once it's gone.
    const [drawnAt, setDrawnAt] = useState<string | null>(null);
    const id = useId();
    const panelRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    // Asks the card's first field to take the focus once it's there.
    const focusAsked = useRef(false);
    // Asks the Filters button to take the focus back once the card is gone, and the frame isn't inert.
    const returnAsked = useRef(false);

    if (askedAt !== null && askedAt !== levelKey) {
        setAskedAt(null);
    }

    const open = askedAt === levelKey && !!filters.form;

    if (open && drawnAt !== levelKey) {
        setDrawnAt(levelKey);
    }

    // Another level's card isn't this one's to fold away: it went with its level.
    const leaving = !open && drawnAt === levelKey;

    useEffect(() => {
        if (!leaving) {
            return;
        }

        const timer = setTimeout(() => setDrawnAt(null), LEAVE_AFTER);

        return () => clearTimeout(timer);
    }, [leaving]);

    useLayoutEffect(() => {
        if (focusAsked.current && panelRef.current) {
            focusAsked.current = false;
            firstFocusable(panelRef.current).focus();
        }

        if (returnAsked.current && !open) {
            returnAsked.current = false;
            buttonRef.current?.focus();
        }
    });

    // Folds it away where the focus is, ending the search too with nothing set, nothing typed and the
    // field closed, as what changing a filter and back left of it is nothing.
    const fold = useCallback(() => {
        setAskedAt(null);

        if (filters.count === 0 && !query && !fieldOpen) {
            stopSearching();
        }
    }, [filters.count, query, fieldOpen, stopSearching]);

    // Escape, the button again, or the dialog's Cancel: the focus goes back to the button.
    const close = () => {
        fold();
        returnAsked.current = true;
    };

    // The dialog's Apply: what it holds in place of what the form held, opening the search for them if
    // it's closed, without the field, or with nothing set, nothing typed and the field closed, the
    // search ended, which clears them all.
    const apply = (values: Readonly<Record<string, unknown>>) => {
        setAskedAt(null);
        returnAsked.current = true;

        if (filters.countOf(values) === 0 && !query && !fieldOpen) {
            stopSearching();
        } else {
            filters.replace(values);
        }
    };

    // A press in the frame outside the card and its button, as a menu's outside press. The dialog's
    // backdrop is the only thing outside it to press, which cancels it.
    useEffect(() => {
        const frame = frameRef.current;

        if (!open || modal || !frame) {
            return;
        }

        const press = (event: PointerEvent) => {
            const target = event.target;

            if (
                !(target instanceof Node) ||
                panelRef.current?.contains(target) ||
                buttonRef.current?.contains(target)
            ) {
                return;
            }

            fold();
        };

        frame.addEventListener("pointerdown", press, true);

        return () => frame.removeEventListener("pointerdown", press, true);
    }, [open, modal, frameRef, fold]);

    // The focus moving on to the rest of the frame, by Tab; going nowhere, or out of the frame, keeps it.
    const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
        const to = event.relatedTarget;

        if (
            open &&
            !modal &&
            to instanceof Node &&
            frameRef.current?.contains(to) &&
            !event.currentTarget.contains(to) &&
            !buttonRef.current?.contains(to)
        ) {
            fold();
        }
    };

    const toggle = () => {
        if (open) {
            close();

            return;
        }

        setAskedAt(levelKey);
        setSession((count) => count + 1);
        focusAsked.current = true;
    };

    const clear = () => {
        filters.clear();
        focusAsked.current = true;
    };

    return {
        open,
        /** Whether the card is drawn: while it shows, and while it folds away. */
        drawn: open || leaving,
        leaving,
        /** Whether the dialog shows, which puts the rest of the frame out of reach. */
        covers: open && modal,
        /** This opening, as the dialog's key, so each starts from what's applied. */
        session,
        id,
        panelRef,
        buttonRef,
        toggle,
        close,
        apply,
        clear,
        handleBlur,
    };
};
