import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, SetStateAction } from "react";

import { useAnnouncer } from "../../hooks/use-announcer";
import { useAssetStates } from "../../hooks/use-asset-states";
import { useChosenColumn } from "../../hooks/use-chosen-column";
import { useFilesDrop, usePicksFolders } from "../../hooks/use-files-drop";
import { useData, useFolder } from "../../hooks/use-folder";
import { useLocale } from "../../hooks/use-locale";
import { useMatchCount } from "../../hooks/use-match-count";
import { useFiltersPanel, useLevelFilters } from "../../hooks/use-level-filters";
import { useLevelSearch } from "../../hooks/use-level-search";
import { useMediaSearch } from "../../hooks/use-media-search";
import { usePicks } from "../../hooks/use-picks";
import { useUploadQueue } from "../../hooks/use-upload-queue";
import { fmClasses } from "../../styles/classes";
import { cx } from "../../utils/cx";
import mediaLayout from "../../styles/media-layout.module.css";
import util from "../../styles/util.module.css";
import { isolate } from "../../utils/bidi";
import { focusLost } from "../../utils/dom";
import { NO_ERRORS } from "../../utils/field-errors";
import { acceptsFile, carriesFiles, pickedFolder, takesUploads, uploadPatterns } from "../../utils/files";
import { isHidden } from "../../utils/hidden";
import { countLimit } from "../../utils/limits";
import {
    byDate,
    checkMediaUpload,
    chooseHeldBy,
    groupMaker,
    groupPicksOf,
    groupRule,
    groupsOfTrail,
    holdOf,
    layoutsOf,
    NO_GROUP_PICKS,
    pickFormOf,
    uploadPlaceName,
    uploadPlaceOf,
    uploadWorksOf,
    withState,
    workOf,
} from "../../utils/media";
import { allows } from "../../utils/permissions";
import { holdsTerms, searchTerms } from "../../utils/search";
import { NO_MODIFIERS, nextSelection } from "../../utils/selection";
import { pressesKey } from "../../utils/shortcut";
import Icon from "../icons/icon";
import Backdrop from "../ui/backdrop";
import Button from "../ui/button";
import Text from "../ui/text";
import UploadPanel from "../uploads/upload-panel";
import { choiceKey } from "./choice-list";
import ChoicesPane from "./choices-pane";
import DropZone from "./drop-zone";
import GroupCreate from "./group-create";
import { MediaFormBody } from "./media-form";
import MediaFilterChips from "./media-filter-chips";
import MediaFilters from "./media-filters";
import MediaFiltersDialog from "./media-filters-dialog";
import MediaGrid from "./media-grid";
import MediaGroup from "./media-group";
import MediaHeader from "./media-header";
import MediaUpload from "./media-upload";
import styles from "./picker-frame.module.css";

import type {
    AssetHold,
    DroppedFiles,
    FileAdapter,
    FileEntry,
    FileUploadItem,
    FolderUpload,
    FollowedAssets,
    MediaAssetDraw,
    MediaGridHandle,
    MediaChoice,
    MediaFiltersVariant,
    MediaLayout,
    MediaPickerValue,
    MediaPickForm,
    MediaPickerSlotProps,
    MediaPickerSlots,
    MediaSection,
    MediaUploadCheck,
    MediaUploadForm,
    UploadItem,
    UploadPlace,
} from "../../types";

export interface PickerFrameProps {
    section: MediaSection;
    adapter: FileAdapter;
    onChoose: ((choices: MediaChoice[]) => void) | undefined;
    pickForm: ((asset: FileEntry, section: MediaSection) => MediaPickForm | null) | undefined;
    onCancel: (() => void) | undefined;
    multiple: boolean;
    maxChoices: number | undefined;
    /** Whether an asset or group can be added beside those already picked, for this use. */
    canSelect:
        | ((
              asset: FileEntry,
              section: MediaSection,
              choices: readonly MediaChoice[],
              trail: readonly FileEntry[] | undefined,
          ) => boolean | string)
        | undefined;
    /** Whether groups can be selected as well as assets. */
    selectGroups: boolean;
    allowUpload: boolean;
    /** Whether New group is offered, where the library makes groups. */
    allowCreateGroups: boolean;
    /** How the library's filters show, where its form doesn't say (`MediaFilterForm.variant`). */
    filtersVariant: MediaFiltersVariant;
    value: readonly MediaPickerValue[] | undefined;
    defaultValue: readonly MediaPickerValue[] | undefined;
    onChange: ((choices: MediaChoice[]) => void) | undefined;
    /** Uploads at once, from `limits`, or the queue's default. */
    uploadLimit: number | undefined;
    /** How long the typing stops before the adapter's `search` is asked, from `limits`, or the default. */
    searchDelay: number | undefined;
    /** The app's own states, drawn in their boxes in place of the picker's (`slots`). */
    slots: MediaPickerSlots;
    /** The app's attributes for the picker's parts (`slotProps`). */
    slotProps: MediaPickerSlotProps;
}

/**
 * An asset selected, with the groups it was selected among, none for one the app gave without them, as
 * that's unknown, and what the app's form holds for it, `NO_VALUES` until it's changed, for the form's
 * defaults.
 */
interface PickerPick {
    asset: FileEntry;
    trail?: readonly FileEntry[];
    values: Record<string, unknown>;
}

/** Who takes the focus as a level shows: the group left, or with none, the first thing in it. */
interface LevelFocus {
    groupId: string | null;
    /** Whether it had to wait for the listing, when the user may have gone on elsewhere. */
    waited: boolean;
    /** What asked for it, as the upload panel's Show, which still having the focus hasn't gone on. */
    from?: Element | null;
    /** Whether Upload takes it where the level holds nothing, as a group just made does. */
    upload?: boolean;
}

/** Files given to the library, as checked before they're sent, and what it asks of them. */
interface UploadStep {
    key: number;
    into: { id: string; name: string };
    /** That level's group, `null` at the library's root, which folders given are made groups in. */
    holder: FileEntry | null;
    check: MediaUploadCheck;
    form: MediaUploadForm | null;
}

/** A file just uploaded, by its entry's id, waiting to be listed, when it's selected. */
interface Arrival {
    key: number;
    uploadId: number;
    folderId: string;
    entryId: string;
    /** Where the backend had it already, or put it, in another group, so it isn't waited for here. */
    placed?: UploadPlace;
}

/** Where an upload went, with the groups on the way there, and where it is once its adapter said more. */
interface UploadLevel {
    folderId: string;
    trail: readonly FileEntry[];
    placed?: UploadPlace;
}

interface GroupHeaderProps {
    draw: (group: FileEntry, section: MediaSection) => ReactNode;
    group: FileEntry;
    section: MediaSection;
}

const NO_CHOICES: readonly MediaChoice[] = [];
const NO_ENTRIES: FileEntry[] = [];
const NO_TRAIL: readonly FileEntry[] = [];
const NO_PICKS = { items: [] as readonly PickerPick[], anchor: null };

const NO_VALUES: Record<string, unknown> = {};
// The choices made from a pick's form's defaults, nothing being changed yet, so what's made from them
// again is too, and they go on following the form.
const DEFAULTED = new WeakSet<object>();

const pickerPickKey = ({ asset }: PickerPick) => asset.id;

/** Whether two picks are one to the app, which a new listing's entry for the asset doesn't change. */
const samePickerPick = (a: PickerPick, b: PickerPick) => a.asset.id === b.asset.id && a.values === b.values;

/** The picks the app's list means, each at the level known of it, or none, with what it holds. */
const pickerPicksGiven = (list: readonly MediaPickerValue[], known: readonly PickerPick[]): PickerPick[] =>
    list.map((given) => ({
        asset: given.asset,
        trail: given.trail ?? known.find((item) => item.asset.id === given.asset.id)?.trail,
        values: DEFAULTED.has(given) ? NO_VALUES : (given.values ?? NO_VALUES),
    }));

/** A choice as the app is handed it, its values its own, known for what it is if it's handed back. */
const handedCopy = (choice: MediaChoice): MediaChoice => {
    const copy = { ...choice, values: { ...choice.values } };

    if (DEFAULTED.has(choice)) {
        DEFAULTED.add(copy);
    }

    return copy;
};

const NO_FOLLOWED: readonly FollowedAssets[] = [];
const NO_ARRIVALS: readonly Arrival[] = [];
const NO_UPLOADS: readonly UploadItem[] = [];
const NO_HOLDS: ReadonlyMap<string, AssetHold> = new Map();

/** How long a file just uploaded is waited for in the listing, in ms. */
const ARRIVAL_WAIT = 10_000;

const isGroup = (entry: FileEntry) => entry.kind === "folder";

/** What the app draws above a group's contents, as a component of its own, so it may use hooks. */
const GroupHeader = ({ draw, group, section }: GroupHeaderProps) => draw(group, section);

const ignore = () => {};

/** Everything inside the picker's root, below the contexts it provides. */
const PickerFrame = ({
    section,
    adapter,
    onChoose,
    pickForm,
    onCancel,
    multiple,
    maxChoices,
    canSelect,
    selectGroups,
    allowUpload,
    allowCreateGroups,
    filtersVariant,
    value,
    defaultValue,
    onChange,
    uploadLimit,
    searchDelay,
    slots,
    slotProps,
}: PickerFrameProps) => {
    const { text, foldLetters, compareNames, formatNumber, formatPercent } = useLocale();
    const { store } = useData();
    const { announcement, announce } = useAnnouncer();
    const {
        query,
        setQuery,
        filters: searchFilters,
        setFilters,
        searching,
        fieldOpen,
        searchInputRef,
        searchButtonRef,
        openSearch,
        stopSearching,
        closeSearch,
        dismissSearch,
    } = useMediaSearch({ component: "MediaPicker" });
    const [trail, setTrail] = useState(NO_TRAIL);
    const openGroup = trail.at(-1);
    const inGroup = !!openGroup;
    const folderId = openGroup?.id ?? section.rootId;
    const levelName = openGroup?.name ?? section.label;
    const { state, reload } = useFolder(section, folderId, true, true);
    // The library's filters at the level open, part of the search, in a card from the header's button.
    const levelFilters = useLevelFilters({
        section,
        adapter,
        group: openGroup ?? null,
        values: searchFilters,
        setValues: setFilters,
    });
    // Each time something here changes the backend, which a search through it is asked again after.
    const [changes, setChanges] = useState(0);
    const search = useLevelSearch(
        section,
        adapter,
        folderId,
        query,
        changes,
        searchDelay,
        levelFilters.filters,
        levelFilters.filtered,
    );
    // The groups an entry shown is in, from the library's root: those open, and any a search found it
    // below them.
    const placeOf = useCallback(
        (id: string) => {
            const below = search.trails.get(id);

            return below ? [...trail, ...groupsOfTrail(below)] : trail;
        },
        [search.trails, trail],
    );
    // What the app is told is made as `choices` is, which needs the listing, and more below that needs
    // the picks, so it's reached through this.
    const choicesOfRef = useRef<(items: readonly PickerPick[]) => MediaChoice[]>(() => []);
    const {
        picks: { items: picks, anchor },
        setPicks,
        dropGone,
    } = usePicks<PickerPick, string, MediaChoice, MediaPickerValue>({
        component: "MediaPicker",
        value,
        defaultValue,
        onChange,
        given: pickerPicksGiven,
        told: (items) => choicesOfRef.current(items).map(handedCopy),
        sameItem: samePickerPick,
        keyOf: pickerPickKey,
    });
    const limit = multiple ? (countLimit(maxChoices, 1) ?? Infinity) : Infinity;
    const panelRef = useRef<HTMLDivElement>(null);
    // The grid of the level shown, which focuses an asset wherever it is, rendered or not.
    const gridRef = useRef<MediaGridHandle>(null);
    const levelFocusRef = useRef<LevelFocus | null>(null);
    const noteId = useId();
    // The app's form for a pick, the library's or else the picker's, either of which turns the column on.
    const asksPicks = !!pickForm || !!section.pickForm;
    const formOf = useCallback((asset: FileEntry) => pickFormOf(asset, section, pickForm), [section, pickForm]);
    const { chosenOverlay, setChosenOverlay, docked, frameRef, chosenRef, openerRef, closeChosen } =
        useChosenColumn(asksPicks);
    // The card of the level's filters, folding away as the frame is pressed outside it, or the dialog
    // of them over the picker, as the form or the app says.
    const modalFilters = (levelFilters.form?.variant ?? filtersVariant) === "dialog";
    const filtersPanel = useFiltersPanel({
        filters: levelFilters,
        levelKey: folderId,
        query,
        fieldOpen,
        modal: modalFilters,
        frameRef,
        stopSearching,
    });

    const [uploadStep, setUploadStep] = useState<UploadStep | null>(null);
    const uploadStepCount = useRef(0);
    const [uploadLevels, setUploadLevels] = useState<ReadonlyMap<number, UploadLevel>>(() => new Map());
    const [arrivals, setArrivals] = useState(NO_ARRIVALS);
    const arrivedRef = useRef(new Set<number>());
    const arrivalCount = useRef(0);
    const pickerRef = useRef<HTMLInputElement>(null);
    // The browser's folder picker, a file input of its own, as it can't take files and folders at once.
    const folderPickerRef = useRef<HTMLInputElement>(null);
    const foldersPickable = usePicksFolders();
    const uploadButtonRef = useRef<HTMLButtonElement>(null);
    // The level New group was pressed in, by its id, so it's open only there.
    const [creatingAt, setCreatingAt] = useState<string | null>(null);
    const newGroupRef = useRef<HTMLButtonElement>(null);

    const relist = useCallback(
        (served: FileAdapter, folderIds: string[]) => {
            setChanges((count) => count + 1);
            store.relist(section.id, served, folderIds);
        },
        [store, section.id],
    );

    // An asset done with being processed: the root and the level open are listed again.
    const relistOpen = useCallback(
        (served: FileAdapter) => relist(served, [section.rootId, folderId]),
        [relist, section.rootId, folderId],
    );

    // What the open level holds: inside a group, in the backend's order; at the root, the newest first.
    const level = useMemo(() => {
        const shown = (state?.entries ?? NO_ENTRIES).filter((entry) => !isHidden(entry));

        return inGroup ? shown : shown.sort(byDate(compareNames));
    }, [state?.entries, compareNames, inGroup]);

    const listed = useMemo(() => level.filter((entry) => !isGroup(entry)), [level]);

    // What the adapter's search found, in its order.
    const found = useMemo(() => search.hits.map(({ entry }) => entry), [search.hits]);

    // Assets being processed, here, among what the search found and among the picks, followed until
    // they're done.
    const processed = useMemo<readonly FollowedAssets[]>(() => {
        const entries = new Map<string, FileEntry>();

        [...listed, ...found.filter((entry) => !isGroup(entry)), ...picks.map(({ asset }) => asset)].forEach((entry) => {
            if (entry.processing?.status === "processing" && !entries.has(entry.id)) {
                entries.set(entry.id, entry);
            }
        });

        return entries.size > 0 ? [{ adapter, entries: [...entries.values()] }] : NO_FOLLOWED;
    }, [listed, found, picks, adapter]);

    const { states, forget } = useAssetStates(processed, relistOpen);
    const said = states.get(adapter);

    const leveled = useMemo(
        () => (said ? level.map((entry) => withState(entry, said.get(entry.id))) : level),
        [level, said],
    );

    const library = useMemo(() => leveled.filter((entry) => !isGroup(entry)), [leveled]);

    // Once the listing has caught up, what was said of its assets is forgotten, so one processed again
    // later is followed afresh.
    useEffect(() => {
        if (state?.status === "ready") {
            forget(
                adapter,
                listed.filter((entry) => !entry.processing).map(({ id }) => id),
            );
        }
    }, [state?.status, listed, adapter, forget]);

    // And once the search has, for what it found elsewhere.
    useEffect(() => {
        if (search.on && search.status === "ready") {
            forget(
                adapter,
                found.filter((entry) => !entry.processing).map(({ id }) => id),
            );
        }
    }, [search.on, search.status, found, adapter, forget]);

    // A pick keeps its entry as last listed, so what's handed over from another level has what's been
    // made of it since.
    useEffect(() => {
        const byId = new Map([...found, ...level].map((entry) => [entry.id, entry]));

        setPicks((previous) => {
            let changed = false;
            const items = previous.items.map((pick) => {
                const now = byId.get(pick.asset.id);

                if (!now || now === pick.asset) {
                    return pick;
                }

                changed = true;

                return { ...pick, asset: now };
            });

            return changed ? { ...previous, items } : previous;
        });
    }, [level, found, setPicks]);

    // What the app's form holds for a pick until it's changed.
    const defaultsOf = useCallback(
        (asset: FileEntry) => (formOf(asset)?.defaults as Record<string, unknown>) ?? NO_VALUES,
        [formOf],
    );

    // What picks are, as they are now: as the open level lists one when it does; picked at this level
    // and listed without it, gone; or else as it was picked.
    const choicesOf = useCallback(
        (items: readonly PickerPick[]) => {
            // Groups too, as one may be picked.
            const byId = state?.status === "ready" ? new Map(leveled.map((entry) => [entry.id, entry])) : undefined;

            return items.flatMap(({ asset, trail: pickedAmong, values }) => {
                const pickedHere = !!pickedAmong && (pickedAmong.at(-1)?.id ?? section.rootId) === folderId;
                const now =
                    byId?.get(asset.id) ?? (byId && pickedHere ? undefined : withState(asset, said?.get(asset.id)));

                if (!now) {
                    return [];
                }

                const choice: MediaChoice = {
                    asset: now,
                    section,
                    values: values === NO_VALUES ? defaultsOf(now) : values,
                    trail: pickedAmong,
                };

                if (values === NO_VALUES) {
                    DEFAULTED.add(choice);
                }

                return [choice];
            });
        },
        [state?.status, leveled, folderId, said, section, defaultsOf],
    );

    const choices = useMemo(() => choicesOf(picks), [choicesOf, picks]);

    useLayoutEffect(() => {
        choicesOfRef.current = choicesOf;
    });

    // What's found to be gone is taken out and told, so the app isn't left holding a pick nothing shows.
    // A listing still loading finds nothing gone.
    useEffect(() => {
        const shown = new Set(choices.map(({ asset }) => asset.id));

        dropGone(picks.map(pickerPickKey).filter((id) => !shown.has(id)));
    }, [choices, picks, dropGone]);

    const selectedIds = useMemo(() => new Set(choices.map(({ asset }) => asset.id)), [choices]);
    const full = choices.length >= limit;
    const sayFull = useCallback(() => announce(text.mediaChoicesFull), [announce, text]);

    // Why the app's `canSelect` refuses an asset beside those picked, given the groups it's in, unknown
    // for a pick the app gave without them; nothing when it allows it.
    const refusalOf = useCallback(
        (
            asset: FileEntry,
            picked: readonly MediaChoice[],
            among: readonly FileEntry[] | undefined,
        ): AssetHold | undefined => {
            const allowed = canSelect?.(asset, section, picked, among) ?? true;

            return allowed === true
                ? undefined
                : { status: "refused", text: typeof allowed === "string" && allowed ? allowed : text.mediaUnavailable };
        },
        [canSelect, section, text],
    );

    // Those of `assets` that can join `picked`, in their order, each asked with those before it, and
    // whether the limit left some out, which is said, as no tile says it.
    const fitting = useCallback(
        (
            assets: readonly FileEntry[],
            picked: readonly MediaChoice[],
            amongOf?: ReadonlyMap<string, readonly FileEntry[]>,
        ) => {
            const growing = [...picked];
            const fit: FileEntry[] = [];

            for (const asset of assets) {
                if (growing.length >= limit) {
                    return { fit, cut: true };
                }

                const among = amongOf?.get(asset.id) ?? placeOf(asset.id);

                if (!refusalOf(asset, growing, among)) {
                    fit.push(asset);
                    growing.push({ asset, section, values: defaultsOf(asset), trail: among });
                }
            }

            return { fit, cut: false };
        },
        [limit, refusalOf, section, defaultsOf, placeOf],
    );

    const terms = useMemo(() => searchTerms(query, foldLetters), [query, foldLetters]);
    // What the adapter's search found, or without one, the open level filtered by name.
    const shownEntries = useMemo(() => {
        if (search.on) {
            return said ? found.map((entry) => withState(entry, said.get(entry.id))) : found;
        }

        return terms.length === 0 ? leveled : leveled.filter((entry) => holdsTerms(foldLetters(entry.name), terms));
    }, [search.on, found, said, leveled, terms, foldLetters]);
    const shownAssets = useMemo(() => shownEntries.filter((entry) => !isGroup(entry)), [shownEntries]);
    const shownGroupIds = useMemo(() => new Set(shownEntries.filter(isGroup).map(({ id }) => id)), [shownEntries]);
    const order = useMemo(() => shownEntries.map(({ id }) => id), [shownEntries]);

    // The groups shown that can be selected, where the app takes them.
    const groupPicks = useMemo(
        () =>
            selectGroups
                ? groupPicksOf(
                      shownEntries.filter(isGroup),
                      section,
                      selectedIds,
                      canSelect &&
                          ((group) => canSelect(group, section, multiple ? choices : NO_CHOICES, placeOf(group.id))),
                  )
                : NO_GROUP_PICKS,
        [selectGroups, shownEntries, section, selectedIds, canSelect, multiple, choices, placeOf],
    );

    // Why those shown can't be added now: being processed, failed, refused by their library, or by the
    // app's rule beside those picked, one at a time none, as it would replace them. Those selected
    // already stay as they are, as they can be taken out, and their rows say it.
    const holds = useMemo(() => {
        const held = new Map<string, AssetHold>(groupPicks.refusals);

        shownAssets.forEach((entry) => {
            const hold =
                holdOf(entry, section, { text, formatPercent }) ??
                (selectedIds.has(entry.id)
                    ? undefined
                    : refusalOf(entry, multiple ? choices : NO_CHOICES, placeOf(entry.id)));

            if (hold) {
                held.set(entry.id, hold);
            }
        });

        return held.size > 0 ? held : NO_HOLDS;
    }, [groupPicks, shownAssets, section, text, formatPercent, selectedIds, refusalOf, multiple, choices, placeOf]);

    const works = useMemo(() => {
        const working = new Map<string, AssetHold>();

        shownAssets.forEach((entry) => {
            const work = workOf(entry, { text, formatPercent });

            if (work) {
                working.set(entry.id, work);
            }
        });

        return working.size > 0 ? working : NO_HOLDS;
    }, [shownAssets, text, formatPercent]);

    // What a pick's form is drawn from and its functions read. The backend's errors have no place here,
    // as what's picked is saved by the app's form around the picker.
    const pickState = useCallback(
        (choice: MediaChoice, index: number, all: readonly MediaChoice[]) => ({
            asset: choice.asset,
            section,
            adapter,
            values: choice.values,
            errors: NO_ERRORS,
            index,
            choices: all,
        }),
        [section, adapter],
    );

    // Why a pick's form isn't ready, by its `ready`; nothing once it is.
    const unfilledOf = useCallback(
        (choice: MediaChoice, index: number, all: readonly MediaChoice[]): AssetHold | undefined => {
            const answer = formOf(choice.asset)?.ready?.(pickState(choice, index, all)) ?? true;

            return answer === true
                ? undefined
                : { status: "unfilled", text: typeof answer === "string" && answer ? answer : text.mediaChoiceUnfilled };
        },
        [formOf, pickState, text],
    );

    // Why picks can't be chosen now, by their keys, which holds Choose back until they can, or are taken
    // out: past the limit, still being processed, failed, refused by their library or the app's rule beside
    // those before them, or their form not ready.
    const choiceHolds = useMemo(() => {
        const held = new Map<string, AssetHold>();

        choices.forEach((choice, index) => {
            const hold: AssetHold | undefined =
                index >= limit
                    ? { status: "refused", text: text.mediaOverLimit(formatNumber(limit)) }
                    : (holdOf(choice.asset, section, { text, formatPercent }) ??
                      refusalOf(choice.asset, choices.slice(0, index), choice.trail) ??
                      unfilledOf(choice, index, choices));

            if (hold) {
                held.set(choiceKey(choice), hold);
            }
        });

        return held.size > 0 ? held : NO_HOLDS;
    }, [choices, limit, section, text, formatNumber, formatPercent, refusalOf, unfilledOf]);

    const holdOfChoice = useCallback((choice: MediaChoice) => choiceHolds.get(choiceKey(choice)), [choiceHolds]);
    const chooseHeld = useMemo(() => chooseHeldBy([...choiceHolds.values()], text), [choiceHolds, text]);

    // What's selected made `ids`: those there stay in their place, and those added go at the end, in the
    // order shown, as many as the limit and the app's rule let in.
    const selectIds = useCallback(
        (ids: ReadonlySet<string>, nextAnchor: string | null) => {
            const kept = picks.filter(({ asset }) => ids.has(asset.id) && selectedIds.has(asset.id));
            const { fit, cut } = fitting(
                shownEntries.filter(
                    (entry) => ids.has(entry.id) && !selectedIds.has(entry.id) && !holds.has(entry.id),
                ),
                choices.filter(({ asset }) => ids.has(asset.id)),
            );

            if (cut) {
                sayFull();
            }

            setPicks({
                items: [
                    ...kept,
                    ...fit.map((asset) => ({ asset, trail: placeOf(asset.id), values: NO_VALUES })),
                ],
                anchor: nextAnchor,
            });
        },
        [picks, selectedIds, choices, fitting, shownEntries, holds, sayFull, placeOf, setPicks],
    );

    // Several at once, a click adds or takes away the asset, and Shift adds those from the last one
    // clicked; one at a time, it selects the asset alone. One held isn't selected, and a group only by
    // its check.
    const press = useCallback(
        (index: number, keys: { toggle: boolean; range: boolean }) => {
            const id = order[index];

            if (id === undefined || (holds.has(id) && !selectedIds.has(id))) {
                return;
            }

            if (shownGroupIds.has(id) && !groupPicks.checks.has(id) && !(multiple && keys.range)) {
                return;
            }

            if (full && !selectedIds.has(id) && !keys.range) {
                sayFull();

                return;
            }

            const base = { ids: selectedIds, anchor };
            // A group's check takes it out again, one at a time too, as nothing else on it could.
            const next =
                multiple || (shownGroupIds.has(id) && selectedIds.has(id))
                    ? nextSelection(base, id, { toggle: true, range: multiple && keys.range }, order)
                    : nextSelection(base, id, NO_MODIFIERS, order);

            selectIds(
                new Set([...next.ids].filter((each) => !shownGroupIds.has(each) || groupPicks.checks.has(each))),
                next.anchor,
            );
        },
        [order, holds, selectedIds, shownGroupIds, groupPicks, multiple, full, sayFull, anchor, selectIds],
    );

    const selectAll = useCallback(() => {
        selectIds(new Set([...selectedIds, ...shownAssets.map(({ id }) => id), ...groupPicks.checks]), order[0] ?? null);
    }, [selectIds, selectedIds, shownAssets, groupPicks, order]);

    const clearSelection = () => {
        setPicks(NO_PICKS);
    };

    // Moves one in the order they're handed over in, from the selected column.
    const moveChoice = useCallback(
        (from: number, to: number) => {
            const byId = new Map(picks.map((pick) => [pick.asset.id, pick]));
            const items = choices.flatMap(({ asset }) => byId.get(asset.id) ?? []);
            const [moved] = items.splice(from, 1);

            if (moved) {
                items.splice(to, 0, moved);
                setPicks((previous) => ({ ...previous, items }));
            }
        },
        [picks, choices, setPicks],
    );

    const removeChoice = useCallback(
        (choice: MediaChoice) => {
            setPicks((previous) => ({
                ...previous,
                items: previous.items.filter(({ asset }) => asset.id !== choice.asset.id),
            }));
        },
        [setPicks],
    );

    // What the app's form holds for one pick, kept with it.
    const setChoiceValues = useCallback(
        (choice: MediaChoice, next: SetStateAction<Record<string, unknown>>) => {
            setPicks((previous) => ({
                ...previous,
                items: previous.items.map((item) => {
                    if (item.asset.id !== choice.asset.id) {
                        return item;
                    }

                    const held = item.values === NO_VALUES ? choice.values : item.values;

                    return { ...item, values: typeof next === "function" ? next(held) : next };
                }),
            }));
        },
        [setPicks],
    );

    // One pick's form, drawn with what it holds, and what can read and change the others.
    const renderDetails = useMemo(
        () =>
            asksPicks
                ? (choice: MediaChoice, index: number) => {
                      const form = formOf(choice.asset);

                      return (
                          form && (
                              <MediaFormBody
                                  form={form}
                                  params={{
                                      ...pickState(choice, index, choices),
                                      setValues: (next: SetStateAction<Record<string, unknown>>) =>
                                          setChoiceValues(choice, next),
                                      setChoiceValues,
                                  }}
                              />
                          )
                      );
                  }
                : undefined,
        [asksPicks, formOf, pickState, choices, setChoiceValues],
    );

    // Hands the picks to the app, each with its values to itself.
    const handOver = useCallback(
        (handed: readonly MediaChoice[]) => onChoose?.(handed.map(handedCopy)),
        [onChoose],
    );

    // Shows another level, with what was over this one gone, and says where it is, as the focus only
    // says what it's on.
    const showLevel = useCallback(
        (next: readonly FileEntry[], groupId: string | null) => {
            levelFocusRef.current = { groupId, waited: false };
            setTrail(next);
            setPicks((previous) => (previous.anchor === null ? previous : { ...previous, anchor: null }));
            stopSearching();
            setUploadStep(null);
            setCreatingAt(null);
            announce(text.mediaInGroup(isolate(next.at(-1)?.name ?? section.label)));
        },
        [stopSearching, announce, text, section.label, setPicks],
    );

    const goToLevel = useCallback(
        (depth: number) => showLevel(trail.slice(0, depth), trail[depth]?.id ?? null),
        [showLevel, trail],
    );

    const enterGroupAt = useCallback(
        (index: number) => {
            const group = shownEntries[index];

            if (group) {
                showLevel([...trail, ...groupsOfTrail(search.trails.get(group.id) ?? []), group], null);
            }
        },
        [shownEntries, showLevel, trail, search.trails],
    );

    const levelUp = useCallback(() => goToLevel(trail.length - 1), [goToLevel, trail.length]);

    // The focus goes in and comes back with the user, once what it goes to is listed: the group left,
    // or the first thing in the level, or with nothing to take it, the search, or Upload when that was
    // asked for. If that took a moment and the focus went elsewhere meanwhile, it stays there.
    useLayoutEffect(() => {
        const asked = levelFocusRef.current;

        if (!asked) {
            return;
        }

        const index = asked.groupId === null ? 0 : shownEntries.findIndex(({ id }) => id === asked.groupId);
        const found = index !== -1 && index < shownEntries.length;

        if (!found && state?.status !== "ready" && state?.status !== "error") {
            asked.waited = true;

            return;
        }

        levelFocusRef.current = null;

        if (asked.waited && !focusLost() && document.activeElement !== asked.from) {
            return;
        }

        if (!found || !gridRef.current?.focusAt(index)) {
            ((asked.upload ? uploadButtonRef.current : null) ?? searchButtonRef.current)?.focus();
        }
    }, [shownEntries, state?.status, folderId, searchButtonRef]);

    const choose = () => {
        if (choices.length > 0 && !chooseHeld) {
            handOver(choices);
        }
    };

    // A double click or Enter: goes into a group, or chooses the asset, with the rest selected when
    // several can be. There's nowhere to open one that can't be chosen, so it only says why.
    const activate = useCallback(
        (index: number) => {
            const entry = shownEntries[index];

            if (!entry) {
                return;
            }

            if (isGroup(entry)) {
                enterGroupAt(index);

                return;
            }

            const hold = holds.get(entry.id);

            if (hold) {
                announce(hold.text);

                return;
            }

            const picked = choices.find(({ asset }) => asset.id === entry.id);

            if (!picked && full) {
                sayFull();

                return;
            }

            // There's no choosing to finish, so it's only selected, the one thing it can be.
            if (!onChoose) {
                if (!picked) {
                    press(index, { toggle: false, range: false });
                }

                return;
            }

            const chosen = picked ?? { asset: entry, section, values: defaultsOf(entry) };
            const handed = multiple ? [...choices.filter((choice) => choice !== chosen), chosen] : [chosen];

            // Its form asks for more first: it's selected instead, its form saying what.
            if (!picked && unfilledOf(chosen, handed.length - 1, handed)) {
                press(index, { toggle: false, range: false });

                return;
            }

            // The others selected hold it back as they hold Choose.
            if (!handed.some((choice) => choiceHolds.has(choiceKey(choice)))) {
                handOver(handed);
            } else if (chooseHeld) {
                announce(chooseHeld);
            }
        },
        [
            shownEntries,
            enterGroupAt,
            holds,
            announce,
            full,
            sayFull,
            multiple,
            choices,
            section,
            defaultsOf,
            unfilledOf,
            choiceHolds,
            handOver,
            onChoose,
            press,
            chooseHeld,
        ],
    );

    // Whether the open level can be changed, by its listing's permissions and its group's own.
    const writable = allows("write", state?.permissions, openGroup?.permissions);

    // Whether the open level takes files: only when the app allows it here, and its library can have them.
    const takesFiles =
        allowUpload && !!adapter.upload && takesUploads(section) && state?.status !== "error" && writable;

    // Whether a group can be made in the open level, when the app allows it here, by the media
    // manager's rules: its library says so for this level, and its adapter makes one from what the
    // library's form holds, or else from a name.
    const newGroupForm = useMemo(
        () =>
            allowCreateGroups && section.groupForm && adapter.createGroup
                ? section.groupForm({ group: null, parent: openGroup ?? null })
                : null,
        [allowCreateGroups, section, adapter, openGroup],
    );
    const createsGroups =
        allowCreateGroups &&
        !!groupRule(section, openGroup ?? null) &&
        (!!newGroupForm || !!adapter.createFolder) &&
        !section.readOnly &&
        state?.status !== "error" &&
        writable;
    const creatingGroup = createsGroups && creatingAt === folderId;
    // Its form is a step in the library's place; a name alone is asked above it.
    const formingGroup = creatingGroup && !!newGroupForm;
    // Whether folders given are made groups, which both uploading and making groups have to be allowed
    // for, and where a form makes them, it has to say what a folder makes (`fromFolder`).
    const takesFolders = takesFiles && createsGroups && (!newGroupForm || !!newGroupForm.fromFolder);

    const closeNewGroup = () => {
        setCreatingAt(null);
        newGroupRef.current?.focus();
    };

    // Made: the level it's in is listed again and the picker goes into it, as it was made to hold
    // what's uploaded next, Upload taking the focus while it holds nothing. Being in it says where the
    // picker is, so that's said with its being made.
    const groupCreated = (group: FileEntry) => {
        setCreatingAt(null);
        relist(adapter, [folderId]);
        showLevel([...trail, group], null);

        if (levelFocusRef.current) {
            levelFocusRef.current.upload = true;
        }

        announce(text.mediaInNewGroup(isolate(group.name)));
    };

    const uploads = useUploadQueue(relist, text.keptBothName);

    useLayoutEffect(() => uploads.queue.setMaxActive(uploadLimit), [uploads.queue, uploadLimit]);

    // The groups folders uploaded are filling, which their tiles show as work usable meanwhile, beside
    // what the backend's doing to the assets.
    const shownWorks = useMemo(() => {
        const filling = uploadWorksOf(uploads.items, adapter, { text, formatPercent });

        return filling.size === 0 ? works : new Map([...works, ...filling]);
    }, [uploads.items, adapter, text, formatPercent, works]);

    // Files into the level open, each its own upload, and folders, each made a group there with
    // everything in it by the library's rules for groups, sent with what the upload form held.
    const sendUpload = useCallback(
        (
            into: UploadStep["into"],
            holder: FileEntry | null,
            files: File[],
            values: Readonly<Record<string, unknown>> | undefined,
            groups: FolderUpload[] = [],
        ) => {
            const ids = [
                ...uploads.queue.add(adapter, into, files, "keepBoth", values),
                ...uploads.queue.addFolders(adapter, into, groups, "keepBoth", {
                    accepts: (file) => acceptsFile(uploadPatterns(section), file),
                    values,
                    makeFolder: groupMaker(section, adapter, text.mediaGroupRefusedIn),
                    folderEntry: holder ?? undefined,
                }),
            ];
            // Files only go into the level open, a step covering it while it asks first.
            const level: UploadLevel = { folderId: into.id, trail };

            setUploadLevels((previous) => new Map([...previous, ...ids.map((id): [number, UploadLevel] => [id, level])]));
        },
        [uploads.queue, adapter, trail, section, text],
    );

    // What was picked, dropped or pasted: checked first, and sent at once when there's nothing to ask or
    // say; otherwise the upload step shows in the library's place.
    const askUpload = useCallback(
        (dropped: DroppedFiles) => {
            if (!takesFiles || dropped.files.length + dropped.folders.length === 0) {
                return;
            }

            const into = { id: folderId, name: levelName };
            const holder = openGroup ?? null;
            const check = checkMediaUpload(
                section,
                adapter,
                dropped,
                folderId,
                takesFolders
                    ? { listed: state?.entries ?? NO_ENTRIES, form: newGroupForm, keptBothName: text.keptBothName }
                    : undefined,
            );
            // Folders are read on the step first, which asks the form of their files too.
            const form =
                check.files.length > 0 && check.groups.length === 0 ? (section.uploadForm?.(check.files) ?? null) : null;
            const leftOut = check.refused.length + check.folders.length + check.misnamed.length > 0;

            if (!leftOut && !form && check.groups.length === 0) {
                sendUpload(into, holder, check.files, undefined);

                return;
            }

            uploadStepCount.current += 1;
            setUploadStep({ key: uploadStepCount.current, into, holder, check, form });
        },
        [
            takesFiles,
            takesFolders,
            folderId,
            levelName,
            openGroup,
            section,
            adapter,
            state?.entries,
            newGroupForm,
            text,
            sendUpload,
        ],
    );

    // Opens the browser's folder picker, which only opens from a click or a key press.
    const pickFolder = useCallback(() => {
        const picker = folderPickerRef.current;

        if (picker) {
            picker.webkitdirectory = true;
            picker.click();
        }
    }, []);

    const closeUploadStep = useCallback(() => {
        const step = panelRef.current?.querySelector("section");

        if (step?.contains(document.activeElement) || focusLost()) {
            uploadButtonRef.current?.focus();
        }

        setUploadStep(null);
    }, []);

    const searchable = !uploadStep && !formingGroup;

    // How many the search found once it's answered, said for each new query, as nothing else says it.
    const matchCount =
        searching && searchable && (search.on ? search.status === "ready" : state?.status === "ready")
            ? shownEntries.length
            : null;

    useMatchCount(query, matchCount, announce, text.searchResultCount, levelFilters.key);

    const patterns = useMemo(() => uploadPatterns(section), [section]);
    const { dropping, offerDrop, leaveDrop, takeDrop, pasteFiles } = useFilesDrop(
        takesFiles && !uploadStep && !formingGroup,
        patterns,
        askUpload,
    );

    // Each upload done, by its entry's id, waits to be listed. One the backend had already, or put in
    // another group, is said, with where it is, which the panel's row keeps.
    useEffect(() => {
        const placed = new Map<number, UploadPlace>();

        uploads.items.forEach((item) => {
            const { id, status, entryId } = item;
            const level = uploadLevels.get(id);

            // A folder made a group shows as its listing has it, never selected, its files being in it.
            if (status !== "done" || arrivedRef.current.has(id) || item.kind === "folder") {
                return;
            }

            arrivedRef.current.add(id);

            if (level === undefined || entryId === undefined) {
                return;
            }

            const place =
                item.kind === "file" ? uploadPlaceOf(item, section.rootId, level.folderId, level.trail) : undefined;
            const key = (arrivalCount.current += 1);

            if (place && item.kind === "file") {
                const said = place.existing ? text.mediaUploadExisting : text.mediaUploadElsewhere;

                placed.set(id, place);
                announce(said(isolate(item.file.name), isolate(uploadPlaceName(place.among, section))));
            }

            setArrivals((previous) => [
                ...previous,
                { key, uploadId: id, folderId: level.folderId, entryId, placed: place?.elsewhere ? place : undefined },
            ]);
            window.setTimeout(
                () => setArrivals((previous) => previous.filter((waiting) => waiting.key !== key)),
                ARRIVAL_WAIT,
            );
        });

        if (placed.size > 0) {
            setUploadLevels(
                (previous) =>
                    new Map(
                        [...previous].map(([id, level]): [number, UploadLevel] => {
                            const place = placed.get(id);

                            return [id, place ? { ...level, placed: place } : level];
                        }),
                    ),
            );
        }
    }, [uploads.items, uploadLevels, section, announce, text]);

    // Once the open level lists what arrived, it's selected, as it was uploaded to be chosen: added to
    // what's selected while there's room, or one at a time, the last to arrive in place of it. One still
    // being processed is selected too, holding Choose back until it's done; one failed, or refused by its
    // library or the app's rule, isn't, nor any there's no room for.
    useEffect(() => {
        const byId = state?.status === "ready" ? new Map(library.map((entry) => [entry.id, entry])) : undefined;
        const here = arrivals.filter(
            (waiting) => waiting.placed || (waiting.folderId === folderId && byId?.has(waiting.entryId)),
        );

        if (here.length === 0) {
            return;
        }

        const keys = new Set(here.map((waiting) => waiting.key));
        // Each with the groups it's in: the level open, or where the backend had it, or put it.
        const amongOf = new Map<string, readonly FileEntry[]>();
        const assets = here
            .flatMap((waiting) => {
                const asset = waiting.placed?.entry ?? byId?.get(waiting.entryId);

                if (asset) {
                    amongOf.set(asset.id, waiting.placed?.among ?? trail);
                }

                return asset ?? [];
            })
            .filter(({ processing }) => processing?.status !== "failed" || processing.usable)
            .filter((asset) => (section.selectable?.(asset) ?? true) === true);
        const among = (asset: FileEntry) => amongOf.get(asset.id) ?? trail;

        setArrivals((previous) => previous.filter((waiting) => !keys.has(waiting.key)));

        const last = (
            multiple ? assets : assets.filter((asset) => !refusalOf(asset, NO_CHOICES, among(asset)))
        ).at(-1);

        if (!last) {
            return;
        }

        if (!multiple) {
            setPicks({ items: [{ asset: last, trail: among(last), values: NO_VALUES }], anchor: last.id });

            return;
        }

        const { fit, cut } = fitting(
            assets.filter(({ id }) => !selectedIds.has(id)),
            choices,
            amongOf,
        );

        if (cut) {
            sayFull();
        }

        setPicks((previous) => ({
            ...previous,
            items: [...previous.items, ...fit.map((asset) => ({ asset, trail: among(asset), values: NO_VALUES }))],
        }));
    }, [state?.status, library, arrivals, folderId, trail, section, multiple, selectedIds, refusalOf, fitting, choices, sayFull]);

    // The open level's uploads, before what it holds: those waiting or being sent, and those done until
    // they're listed. A folder shows until the group made of it is listed, whose tile then says how far
    // its upload has got.
    const shownUploads = useMemo(() => {
        // Not what the backend has in another group, which isn't waited for here.
        const waiting = new Set(arrivals.flatMap((arrival) => (arrival.placed ? [] : arrival.uploadId)));
        const listedIds = new Set(level.map(({ id }) => id));
        const shown = uploads.items.filter((item) => {
            const active = item.status === "queued" || item.status === "uploading";
            const here = uploadLevels.get(item.id)?.folderId === folderId;

            return item.kind === "folder"
                ? here && active && !(item.entryId !== undefined && listedIds.has(item.entryId))
                : here && (active || waiting.has(item.id));
        });

        return shown.length > 0 ? shown : NO_UPLOADS;
    }, [folderId, arrivals, uploads.items, uploadLevels, level]);

    const clearUploads = useCallback(() => {
        uploads.queue.clear();

        const kept = new Set(uploads.queue.getItems().map((item) => item.id));

        setUploadLevels((previous) => new Map([...previous].filter(([id]) => kept.has(id))));
        arrivedRef.current.forEach((id) => !kept.has(id) && arrivedRef.current.delete(id));
    }, [uploads.queue]);

    // Where a finished upload is, for its row in the panel, when its adapter gave a trail: the groups
    // the backend had it in or put it in, or else the level it went into.
    const uploadPlaceText = useCallback(
        (item: FileUploadItem) => {
            const placed = uploadLevels.get(item.id)?.placed;

            return placed ? uploadPlaceName(placed.among, section) : item.folder.name;
        },
        [uploadLevels, section],
    );

    const canShowUpload = useCallback(
        (item: UploadItem) =>
            (item.kind === "folder" ? !!item.entry : !!uploadLevels.get(item.id)?.placed) && item.adapter === adapter,
        [uploadLevels, adapter],
    );

    // What the backend had already, or put in another group, is gone to, its tile taking the focus once
    // it's listed, as there's no asset view here; one in the level shown takes it at once. A folder goes
    // into the group made of it.
    const showUpload = useCallback(
        (item: UploadItem) => {
            const uploaded = uploadLevels.get(item.id);

            if (item.kind === "folder") {
                if (uploaded && item.entry && canShowUpload(item)) {
                    showLevel([...uploaded.trail, item.entry], null);

                    if (levelFocusRef.current) {
                        levelFocusRef.current.from = document.activeElement;
                    }
                }

                return;
            }

            const placed = uploaded?.placed;

            if (!placed || !canShowUpload(item)) {
                return;
            }

            const here = !searching && (placed.among.at(-1)?.id ?? section.rootId) === folderId;
            const index = here ? shownEntries.findIndex(({ id }) => id === placed.entry.id) : -1;

            if (index !== -1 && gridRef.current?.focusAt(index)) {
                return;
            }

            showLevel(placed.among, placed.entry.id);

            if (levelFocusRef.current) {
                levelFocusRef.current.from = document.activeElement;
            }
        },
        [uploadLevels, canShowUpload, searching, section.rootId, folderId, shownEntries, showLevel],
    );

    const drawAsset = useMemo<MediaAssetDraw | undefined>(() => {
        const draw = section.renderAsset;

        return draw && ((params) => draw({ ...params, section }));
    }, [section]);
    const drawGroup = useMemo<MediaAssetDraw | undefined>(() => {
        const draw = section.renderGroup;

        return draw && ((params) => draw({ ...params, section }));
    }, [section]);

    // The layouts the library offers, the first as it starts, the app keeping nothing of them here.
    const offeredLayouts = layoutsOf(section);
    const [chosenLayout, setChosenLayout] = useState<MediaLayout>();
    const layout = chosenLayout && offeredLayouts.includes(chosenLayout) ? chosenLayout : offeredLayouts[0];
    const otherLayout = offeredLayouts.find((each) => each !== layout);

    // What was at the top stays there in the other layout, as rows and tiles aren't the same height,
    // which the grid's lines see to (`useVirtualLines`).
    const switchLayout = () => setChosenLayout(otherLayout);

    const count = choices.length;
    const limited = limit !== Infinity;
    const selectedText = limited
        ? text.mediaSelectedOf(formatNumber(count), formatNumber(limit))
        : multiple && count > 0
          ? text.mediaSelected(count)
          : undefined;
    const badge = limited
        ? text.mediaCountOf(formatNumber(count), formatNumber(limit))
        : multiple && count > 0
          ? formatNumber(count)
          : undefined;
    const note = chooseHeld ?? (count === limit ? text.mediaChoicesFull : undefined);
    // One at a time with nothing selected, there's no column to show.
    const chosenEmpty = !multiple && count === 0;
    const failure = search.on ? search.error : state?.error;
    const errorMessage =
        (search.on ? search.status : state?.status) !== "error"
            ? undefined
            : failure instanceof Error && failure.message
              ? isolate(failure.message)
              : search.on
                ? text.searchFailed(isolate(levelName))
                : inGroup
                  ? text.mediaGroupLoadFailed
                  : undefined;

    return (
        <div
            ref={frameRef}
            className={styles.frame}
            data-column={asksPicks}
            onKeyDown={(event) => {
                // Ctrl+F or ⌘F opens the search, in place of the browser's find, as the media manager's does.
                if (
                    pressesKey(event, "f") &&
                    (event.ctrlKey || event.metaKey) &&
                    !event.shiftKey &&
                    !event.altKey &&
                    !event.defaultPrevented &&
                    event.target instanceof Node &&
                    event.currentTarget.contains(event.target) &&
                    searchable &&
                    !chosenOverlay &&
                    !filtersPanel.covers
                ) {
                    event.preventDefault();
                    openSearch();
                }
            }}
            // Files dropped where they aren't taken are refused, or the browser would open them. A picker
            // is often in a dialog of a media manager's form, where these would bubble to it through the
            // portal and upload there, so none of them leaves.
            onDragEnter={(event) => event.stopPropagation()}
            onDragOver={(event) => {
                event.stopPropagation();

                if (carriesFiles(event) && !event.defaultPrevented) {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "none";
                }
            }}
            onDragLeave={(event) => event.stopPropagation()}
            onDrop={(event) => {
                event.stopPropagation();

                if (carriesFiles(event) && !event.defaultPrevented) {
                    event.preventDefault();
                }
            }}
            onPaste={(event) => event.stopPropagation()}
        >
            {/* Out of reach while the filters' dialog is over the picker, as its foot is. */}
            <div className={styles.body} inert={filtersPanel.covers}>
                <div className={styles.main}>
                    <MediaHeader
                        section={section}
                        trail={trail}
                        onGoToLevel={goToLevel}
                        onGroupDetails={undefined}
                        groupDetailsRef={null}
                        several={false}
                        librariesOpen={false}
                        librariesOpenerRef={null}
                        onOpenLibraries={ignore}
                        searchable={searchable}
                        // The field, opened or holding what's typed; filters alone search without it.
                        searching={fieldOpen && searchable}
                        query={query}
                        searchInputRef={searchInputRef}
                        searchButtonRef={searchButtonRef}
                        onQueryChange={setQuery}
                        // Closing the field keeps the filters set, with their chips, clearing what's typed.
                        onToggleSearch={() => (fieldOpen ? closeSearch(levelFilters.count > 0) : openSearch())}
                        onCloseSearch={() => closeSearch(levelFilters.count > 0)}
                        onDismissSearch={() => dismissSearch(levelFilters.count > 0)}
                        onFocusAssets={() =>
                            panelRef.current?.querySelector<HTMLElement>('[role="listbox"] [role="option"][tabindex="0"]')?.focus()
                        }
                        onToggleFilters={levelFilters.form ? filtersPanel.toggle : undefined}
                        filtersOpen={filtersPanel.open}
                        filterCount={levelFilters.count}
                        filtersId={filtersPanel.id}
                        filtersButtonRef={filtersPanel.buttonRef}
                        otherLayout={uploadStep || formingGroup ? undefined : otherLayout}
                        onSwitchLayout={switchLayout}
                        onNewGroup={
                            createsGroups && !uploadStep
                                ? () => (creatingGroup ? closeNewGroup() : setCreatingAt(folderId))
                                : undefined
                        }
                        newGroupLabel={newGroupForm?.title ?? text.mediaNewGroup}
                        creatingGroup={creatingGroup}
                        newGroupRef={newGroupRef}
                        onUpload={takesFiles && !formingGroup ? () => pickerRef.current?.click() : undefined}
                        uploadRef={uploadButtonRef}
                        onUploadFolder={
                            takesFolders && foldersPickable && !formingGroup && !uploadStep ? pickFolder : undefined
                        }
                        attributes={slotProps.header}
                    />
                    {takesFolders && (
                        <input
                            ref={folderPickerRef}
                            type="file"
                            hidden
                            tabIndex={-1}
                            onChange={(event) => {
                                const folder = pickedFolder(Array.from(event.target.files ?? []));

                                event.target.value = "";

                                if (folder) {
                                    askUpload({ files: [], folders: [folder] });
                                }
                            }}
                        />
                    )}
                    {takesFiles && (
                        <input
                            ref={pickerRef}
                            type="file"
                            multiple={multiple}
                            hidden
                            tabIndex={-1}
                            accept={typeof section.acceptUploads === "string" ? section.acceptUploads : undefined}
                            onChange={(event) => {
                                const files = Array.from(event.target.files ?? []);

                                // Emptied, so picking the same files again still changes it.
                                event.target.value = "";
                                askUpload({ files, folders: [] });
                            }}
                        />
                    )}
                    <div
                        ref={panelRef}
                        className={styles.panel}
                        onDragEnter={offerDrop}
                        onDragOver={offerDrop}
                        onDragLeave={leaveDrop}
                        onDrop={takeDrop}
                        onPaste={pasteFiles}
                    >
                        <div className={styles.grid} data-covered={!!uploadStep || formingGroup}>
                            {filtersPanel.drawn && !modalFilters && levelFilters.form && levelFilters.params && (
                                <MediaFilters
                                    // Each level's own, as each asks the library for its own form.
                                    key={`filters/${folderId}`}
                                    ref={filtersPanel.panelRef}
                                    id={filtersPanel.id}
                                    form={levelFilters.form}
                                    params={levelFilters.params}
                                    count={levelFilters.count}
                                    heldBack={levelFilters.heldBack}
                                    leaving={filtersPanel.leaving}
                                    anchorRef={filtersPanel.buttonRef}
                                    onClear={filtersPanel.clear}
                                    onClose={filtersPanel.close}
                                    onBlur={filtersPanel.handleBlur}
                                />
                            )}
                            {levelFilters.names && (
                                <MediaFilterChips
                                    key={`chips/${folderId}`}
                                    chips={levelFilters.chips}
                                    onRemove={levelFilters.removeChip}
                                    onClear={levelFilters.clear}
                                    onEmptied={() => filtersPanel.buttonRef.current?.focus()}
                                />
                            )}
                            {creatingGroup && !newGroupForm && (
                                <GroupCreate
                                    // Beside the grid, so it can't have the same key, which would leave it behind.
                                    key={`new/${folderId}`}
                                    adapter={adapter}
                                    parentId={folderId}
                                    onCancel={closeNewGroup}
                                    onCreated={groupCreated}
                                    onLeft={() => relist(adapter, [folderId])}
                                />
                            )}
                            <MediaGrid
                                key={folderId}
                                ref={gridRef}
                                entries={shownEntries}
                                trails={search.trails}
                                uploads={shownUploads}
                                kind={section.kind}
                                layout={layout}
                                adapter={adapter}
                                drawAsset={drawAsset}
                                drawGroup={drawGroup}
                                opensGroups={false}
                                opensAssets={false}
                                header={
                                    openGroup &&
                                    section.groupHeader && (
                                        <GroupHeader draw={section.groupHeader} group={openGroup} section={section} />
                                    )
                                }
                                label={levelName}
                                selectedIds={selectedIds}
                                holds={holds}
                                works={shownWorks}
                                groupChecks={groupPicks.checks}
                                full={full}
                                multiple={multiple}
                                status={search.on ? search.status : (state?.status ?? "loading")}
                                hasMedia={search.on || leveled.length > 0}
                                busy={search.on ? search.searching : state?.status === "loading" || !!state?.checking}
                                error={errorMessage}
                                onRetry={search.on ? search.retry : reload}
                                onPress={press}
                                onActivate={activate}
                                onEnterGroup={enterGroupAt}
                                onLevelUp={inGroup ? levelUp : undefined}
                                onOpen={ignore}
                                onSelectAll={selectAll}
                                section={section}
                                group={openGroup ?? null}
                                query={query}
                                filters={levelFilters.filtered ? levelFilters.filters : undefined}
                                onUpload={takesFiles ? () => pickerRef.current?.click() : undefined}
                                slots={slots}
                                assetSlot={slotProps.asset}
                            />
                        </div>
                        {uploadStep && (
                            <MediaUpload
                                key={uploadStep.key}
                                section={section}
                                levelName={uploadStep.into.name}
                                adapter={adapter}
                                check={uploadStep.check}
                                form={uploadStep.form}
                                onCancel={closeUploadStep}
                                onUpload={(values, groups) => {
                                    sendUpload(uploadStep.into, uploadStep.holder, uploadStep.check.files, values, groups);
                                    closeUploadStep();
                                }}
                            />
                        )}
                        {formingGroup && newGroupForm && (
                            <MediaGroup
                                key={`new/${folderId}`}
                                group={null}
                                parent={openGroup ?? null}
                                parentId={folderId}
                                section={section}
                                adapter={adapter}
                                form={newGroupForm}
                                backLabel={text.mediaBackToLibrary(isolate(levelName))}
                                onCancel={closeNewGroup}
                                onDone={(made) => made && groupCreated(made)}
                                onLeft={() => relist(adapter, [folderId])}
                            />
                        )}
                        {dropping && <DropZone label={text.mediaDropToUpload(isolate(levelName))} />}
                    </div>
                    {uploads.items.length > 0 && (
                        <div className={styles.uploads}>
                            <UploadPanel
                                items={uploads.items}
                                onCancel={uploads.queue.cancel}
                                onRetry={uploads.queue.retry}
                                onShow={showUpload}
                                canShow={canShowUpload}
                                placeOf={uploadPlaceText}
                                onCancelAll={uploads.queue.cancelAll}
                                onClear={clearUploads}
                            />
                        </div>
                    )}
                </div>
                {asksPicks && (
                    <>
                        <Backdrop
                            open={chosenOverlay && !docked && !chosenEmpty}
                            className={mediaLayout.chosenBackdrop}
                            onClick={closeChosen}
                        />
                        <div
                            ref={chosenRef}
                            className={mediaLayout.chosenColumn}
                            data-overlay={chosenOverlay}
                            data-empty={chosenEmpty}
                            onKeyDown={(event) => {
                                // Stopped here, or it would reach a dialog around the picker and close that too.
                                if (event.key === "Escape" && !docked && !event.defaultPrevented) {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    closeChosen();
                                }
                            }}
                        >
                            <ChoicesPane
                                choices={choices}
                                adapter={adapter}
                                multiple={multiple}
                                renderDetails={renderDetails}
                                problemsOf={undefined}
                                holdOf={holdOfChoice}
                                held={undefined}
                                badge={badge}
                                selectedText={selectedText}
                                note={undefined}
                                onRemove={removeChoice}
                                onMove={moveChoice}
                                onClear={clearSelection}
                                onChoose={undefined}
                                onShowInLibrary={undefined}
                                onClose={closeChosen}
                                attributes={slotProps.chosen}
                            />
                        </div>
                    </>
                )}
            </div>
            <div className={cx(styles.foot, fmClasses.mediaPickerFooter)} inert={filtersPanel.covers}>
                {asksPicks ? (
                    !chosenEmpty && (
                        <Button
                            ref={openerRef}
                            color="inherit"
                            aria-expanded={chosenOverlay}
                            endIcon={<Icon name="expand" fontSize="small" />}
                            className={styles.opener}
                            onClick={() => setChosenOverlay(true)}
                        >
                            {selectedText ?? text.mediaChosen}
                        </Button>
                    )
                ) : (
                    <>
                        {selectedText && <Text className={styles.count}>{selectedText}</Text>}
                        {multiple && count > 0 && (
                            <Button size="small" color="inherit" onClick={clearSelection}>
                                {text.mediaClearSelection}
                            </Button>
                        )}
                    </>
                )}
                <Text id={noteId} className={styles.note}>
                    {note}
                </Text>
                {onCancel && (
                    <Button color="inherit" onClick={onCancel}>
                        {text.cancel}
                    </Button>
                )}
                {onChoose && (
                    <Button
                        variant="contained"
                        disableElevation
                        disabled={count === 0 || !!chooseHeld}
                        aria-describedby={chooseHeld ? noteId : undefined}
                        onClick={choose}
                    >
                        {text.mediaChoose}
                    </Button>
                )}
            </div>
            {filtersPanel.drawn && modalFilters && levelFilters.form && levelFilters.params && (
                <MediaFiltersDialog
                    // Each level's own, as each asks the library for its own form, and each opening's own,
                    // so it starts from what's applied.
                    key={`filters/${folderId}/${filtersPanel.session}`}
                    ref={filtersPanel.panelRef}
                    id={filtersPanel.id}
                    form={levelFilters.form}
                    params={levelFilters.params}
                    defaults={levelFilters.defaults}
                    countOf={levelFilters.countOf}
                    readinessOf={levelFilters.readinessOf}
                    leaving={filtersPanel.leaving}
                    onApply={filtersPanel.apply}
                    onCancel={filtersPanel.close}
                />
            )}
            <div role="status" className={util.visuallyHidden}>
                {/* A space every other time, so the same message said again is heard again. */}
                {announcement && `${announcement.message}${announcement.id % 2 === 0 ? " " : ""}`}
            </div>
        </div>
    );
};

export default PickerFrame;
