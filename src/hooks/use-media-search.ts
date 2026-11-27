import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { useSetting } from "./use-setting";

import type { MediaSearch } from "../types";

interface MediaSearchOptions {
    /** Names the component in the warnings about switching between controlled and not. */
    component: string;
    /** The app's search, when it keeps it: null while closed. */
    value?: MediaSearch | null;
    /** Where it starts, while the app doesn't keep it. */
    defaultValue?: MediaSearch | null;
    /** Told the search as it opens, as what's typed changes, and as it closes. */
    onChange?: (search: MediaSearch | null) => void;
}

type Filters = Readonly<Record<string, unknown>>;

const sameSearch = (a: MediaSearch | null, b: MediaSearch | null) =>
    a === b || (!!a && !!b && a.query === b.query && a.filters === b.filters);

/**
 * The search of a media library's header, the media manager's and the picker's: open or not, what's
 * typed and what the library's filters hold, as one value the app may keep (`MediaSearch`, null while
 * closed), and giving the focus to it and back, as the file manager's search does. Opening it focuses
 * the field, or, open already, selects what's typed; closing it with the focus in the field gives the
 * focus back to what had it, or else to the search button. A change the app keeps is only asked for,
 * and the field is focused once it shows.
 *
 * The field shows while it's been opened (its button, Ctrl+F, the app) or holds what's typed
 * (`fieldOpen`), not for the filters alone: what their card or dialog sets is part of the search, so
 * the search runs, but the chips under the header say what narrows it, and the field showing behind
 * the card would only fold it away as it's pressed. Closing the field, or leaving it with nothing
 * typed, ends the search while no filter is set, and with some, clears only what's typed
 * (`keepFilters`), the filters staying with their chips.
 */
export const useMediaSearch = ({ component, value, defaultValue = null, onChange }: MediaSearchOptions) => {
    const [search, setSearch] = useSetting<MediaSearch | null>({
        name: "search",
        component,
        value,
        defaultValue,
        onChange,
        equal: sameSearch,
    });
    const query = search?.query ?? "";
    const filters = search?.filters;
    const searching = search !== null;
    // Whether the field was opened, so it stays as what's typed is cleared; never once the search ends.
    const [fieldOpened, setFieldOpened] = useState(false);

    if (fieldOpened && search === null) {
        setFieldOpened(false);
    } else if (!fieldOpened && search !== null && query !== "") {
        setFieldOpened(true);
    }

    const fieldOpen = search !== null && (fieldOpened || query !== "");
    const searchInputRef = useRef<HTMLInputElement>(null);
    const searchButtonRef = useRef<HTMLButtonElement>(null);
    // What had the focus as the search opened, to give it back to as it closes.
    const searchOpenerRef = useRef<HTMLElement | null>(null);
    // Asks the field to take the focus once it's there, as it's only drawn by the render that follows.
    const focusSearchAsked = useRef(false);

    useLayoutEffect(() => {
        if (focusSearchAsked.current) {
            focusSearchAsked.current = false;
            searchInputRef.current?.focus();
            searchInputRef.current?.select();
        }
    });

    // What's typed, while it's open.
    const setQuery = useCallback(
        (typed: string) => setSearch((current) => (current ? { ...current, query: typed } : current)),
        [setSearch],
    );

    /** What the filters hold, made from what they hold now, opening the search if it's closed, but not its field. */
    const setFilters = useCallback(
        (update: (current: Filters | undefined) => Filters | undefined) =>
            setSearch((current) => ({ ...current, query: current?.query ?? "", filters: update(current?.filters) })),
        [setSearch],
    );

    // What had the focus as the field opened, for closing it to give the focus back to, filters set
    // or not.
    const keepOpener = () => {
        if (!fieldOpen) {
            searchOpenerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }
    };

    /** Opens it, with `typed` in it, or what's typed staying, and `given` in place of the filters, or theirs staying. */
    const openSearch = (typed?: string, given?: Filters) => {
        keepOpener();
        setFieldOpened(true);
        focusSearchAsked.current = true;
        setSearch((current) => ({
            ...current,
            query: typed ?? current?.query ?? "",
            ...(given !== undefined && { filters: given }),
        }));

        const input = searchInputRef.current;

        if (input) {
            focusSearchAsked.current = false;
            input.focus();
            input.select();
        }
    };

    const stopSearching = useCallback(() => {
        setSearch(null);
        setFieldOpened(false);
        searchOpenerRef.current = null;
    }, [setSearch]);

    /**
     * Closes the field where the focus is, ending the search, or with `keepFilters`, while some are
     * set, only clearing what's typed.
     */
    const dismissSearch = (keepFilters = false) => {
        if (keepFilters) {
            setSearch((current) => current && { ...current, query: "" });
            setFieldOpened(false);
            searchOpenerRef.current = null;
        } else {
            stopSearching();
        }
    };

    /** Closes the field as `dismissSearch` does, giving the focus back from it to what had it as it opened. */
    const closeSearch = (keepFilters = false) => {
        const opener = searchOpenerRef.current;

        if (searchInputRef.current?.closest('[role="search"]')?.contains(document.activeElement)) {
            if (opener && opener !== document.body) {
                opener.focus();
            }

            if (document.activeElement !== opener) {
                searchButtonRef.current?.focus();
            }
        }

        dismissSearch(keepFilters);
    };

    return {
        search,
        query,
        setQuery,
        filters,
        setFilters,
        searching,
        /** Whether the field shows in the header, in place of the name. */
        fieldOpen,
        searchInputRef,
        searchButtonRef,
        openSearch,
        stopSearching,
        closeSearch,
        dismissSearch,
    };
};
