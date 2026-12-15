import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, DragEvent, ReactNode, Ref, SetStateAction } from "react";
import { createPortal } from "react-dom";

import { DragContext } from "../../contexts/drag-context";
import { useAnnouncer } from "../../hooks/use-announcer";
import { useAssetStates } from "../../hooks/use-asset-states";
import { overlays, useChosenColumn } from "../../hooks/use-chosen-column";
import { warnOfUnknownMove } from "../../hooks/use-dev-checks";
import { useEntryDrag } from "../../hooks/use-entry-drag";
import { useData, useFolder } from "../../hooks/use-folder";
import { useFilesDrop, usePicksFolders } from "../../hooks/use-files-drop";
import { useFiltersPanel, useLevelFilters } from "../../hooks/use-level-filters";
import { useLevelSearch } from "../../hooks/use-level-search";
import { useLocale } from "../../hooks/use-locale";
import { useMatchCount } from "../../hooks/use-match-count";
import { useMediaSearch } from "../../hooks/use-media-search";
import { usePicks } from "../../hooks/use-picks";
import type { PicksState } from "../../hooks/use-picks";
import { useTransferQueue } from "../../hooks/use-transfer-queue";
import { useSetting } from "../../hooks/use-setting";
import { useUploadQueue } from "../../hooks/use-upload-queue";
import { folderKey } from "../../store/folder-store";
import { fmClasses } from "../../styles/classes";
import mediaLayout from "../../styles/media-layout.module.css";
import util from "../../styles/util.module.css";
import { runToolbarShortcut } from "../../utils/action-groups";
import { isolate } from "../../utils/bidi";
import { cx } from "../../utils/cx";
import { focusLost } from "../../utils/dom";
import { NO_ERRORS, choiceMessages, countErrorsAt } from "../../utils/field-errors";
import { acceptsFile, carriesFiles, pickedFolder, takesFile, takesUploads, uploadPatterns } from "../../utils/files";
import { isHidden } from "../../utils/hidden";
import { countLimit } from "../../utils/limits";
import {
    byDate,
    checkMediaUpload,
    checkPartUpload,
    checkReplacement,
    chooseHeldBy,
    fieldsForMany,
    groupMaker,
    groupPicksOf,
    groupRule,
    groupsOfTrail,
    holdOf,
    layoutsOf,
    holdsNoneOf,
    librariesTaking,
    mediaToolbarGroups,
    movePlaceName,
    NO_GROUP_PICKS,
    pickFormOf,
    takesFrom,
    trailAfter,
    uploadPlaceName,
    uploadPlaceOf,
    uploadWorksOf,
    withState,
    workOf,
} from "../../utils/media";
import { allows } from "../../utils/permissions";
import { partNameOf } from "../../utils/property-value";
import { holdsTerms, searchTerms } from "../../utils/search";
import { isMoving } from "../../utils/transfer";
import { NO_MODIFIERS, nextSelection } from "../../utils/selection";
import { pressesKey, typesInField } from "../../utils/shortcut";
import DragPreview from "../drag/drag-preview";
import { FileTypeIcon, FolderTypeIcon } from "../icons/file-icon";
import Icon from "../icons/icon";
import NoticeBar from "../notice/notice-bar";
import TransferPanel from "../transfers/transfer-panel";
import Backdrop from "../ui/backdrop";
import Text from "../ui/text";
import UploadPanel from "../uploads/upload-panel";
import AssetDelete from "./asset-delete";
import { choiceKey } from "./choice-list";
import ChoicesPane from "./choices-pane";
import ChooseBar from "./choose-bar";
import DropZone from "./drop-zone";
import GroupCreate from "./group-create";
import LibraryList from "./library-list";
import MediaAsset from "./media-asset";
import MediaEditMany from "./media-edit-many";
import { ChoiceMessages, PickFormBody } from "./media-form";
import styles from "./media-frame.module.css";
import MediaFilterChips from "./media-filter-chips";
import MediaFilters from "./media-filters";
import MediaFiltersDialog from "./media-filters-dialog";
import MediaGrid from "./media-grid";
import MediaGroup from "./media-group";
import MediaHeader from "./media-header";
import MediaMove from "./media-move";
import MediaProcess from "./media-process";
import MediaUpload from "./media-upload";
import SelectionBar from "./selection-bar";

import type { PropertiesCache } from "../../store/properties-cache";
import type { TransferEnded } from "../../store/transfer-queue";
import type { Notice } from "../notice/notice-bar";
import type {
    AssetHold,
    DraggedEntries,
    DragSource,
    DroppedFiles,
    DropInto,
    DropTarget,
    EntrySelection,
    FileAdapter,
    FileEntry,
    FilePreviewer,
    FileUploadItem,
    FieldErrors,
    FollowedAssets,
    FolderRef,
    FolderUpload,
    HeldPress,
    MediaActionGroup,
    MediaAssetDraw,
    MediaGridHandle,
    MediaAssetParams,
    MediaChoice,
    MediaFiltersVariant,
    MediaGroupForm,
    MediaLayout,
    MediaLayouts,
    MediaLocation,
    MediaLocationChangeReason,
    MediaManagerApi,
    MediaManagerSlotProps,
    MediaManagerSlots,
    MediaPickForm,
    MediaProcessForm,
    MediaSearch,
    MediaSection,
    MediaSectionGroup,
    MediaUploadCheck,
    MediaUploadForm,
    MediaViewed,
    PropertyDefinition,
    PropertyDefinitionGroup,
    PropertyErrorKeyParams,
    PropertyUpload,
    ToolbarGroup,
    TransferItem,
    UploadItem,
    UploadPlace,
} from "../../types";

export interface MediaFrameProps {
    groups: readonly MediaSectionGroup[];
    adapter: FileAdapter;
    multiple: boolean;
    /** How many can be selected at once with `multiple`. */
    maxChoices: number | undefined;
    /** Whether an asset can be added beside those already picked, for this use. */
    canSelect:
        | ((
              asset: FileEntry,
              section: MediaSection,
              choices: readonly MediaChoice[],
              trail: readonly FileEntry[] | undefined,
          ) => boolean | string)
        | undefined;
    /** Whether groups can be selected as well as assets, while the app takes a pick. */
    selectGroups: boolean;
    /** The app's actions in the header. */
    actions: readonly MediaActionGroup[] | undefined;
    /** Whether what's shown can't be dragged onto a group or a step of the path while browsing. */
    disableDrag: boolean;
    /** How a library's filters show, where its form doesn't say (`MediaFilterForm.variant`). */
    filtersVariant: MediaFiltersVariant;
    onChoose: ((choices: MediaChoice[]) => void) | undefined;
    pickForm: ((asset: FileEntry, section: MediaSection) => MediaPickForm | null) | undefined;
    /** What an asset shows as it's opened, where its library has no `properties` of its own. */
    properties: ((asset: FileEntry, section: MediaSection) => PropertyDefinitionGroup[]) | undefined;
    /** The media manager's own previewers, asked after a library's. */
    previewers: readonly FilePreviewer[] | undefined;
    /** Draws the assets of the libraries with no `renderAsset` of their own. */
    renderAsset: ((params: MediaAssetParams) => ReactNode) | undefined;
    /** Draws the groups of the libraries with no `renderGroup` of their own. */
    renderGroup: ((params: MediaAssetParams) => ReactNode) | undefined;
    /** Draws what's above an open group's contents, in the libraries with no `groupHeader` of their own. */
    groupHeader: ((group: FileEntry, section: MediaSection) => ReactNode) | undefined;
    /** The layout each library is shown in, when the app keeps them. */
    layout: MediaLayouts | undefined;
    /** Where the libraries' layouts start, while it doesn't. */
    defaultLayout: MediaLayouts | undefined;
    onLayoutChange: ((layout: MediaLayouts) => void) | undefined;
    /** The library shown and the group open in it, when the app keeps it; null for the first library's root. */
    location: MediaLocation | null | undefined;
    /** Where it starts, while the app doesn't keep it. */
    defaultLocation: MediaLocation | undefined;
    onLocationChange: ((location: MediaLocation, reason: MediaLocationChangeReason) => void) | undefined;
    /** What's shown in the library's place, when the app keeps it; null for the library itself. */
    viewed: MediaViewed | null | undefined;
    /** What's shown in the library's place as it mounts, while the app doesn't keep it. */
    defaultViewed: MediaViewed | undefined;
    onViewedChange: ((viewed: MediaViewed | null) => void) | undefined;
    /** The search, when the app keeps it; null while closed. */
    search: MediaSearch | null | undefined;
    /** The search as it mounts, while the app doesn't keep it. */
    defaultSearch: MediaSearch | undefined;
    onSearchChange: ((search: MediaSearch | null) => void) | undefined;
    /** Uploads at once, from `limits`, or the queue's default. */
    uploadLimit: number | undefined;
    /** Moves at once, from `limits`, or the queue's default. */
    transferLimit: number | undefined;
    /** How long the typing stops before the adapter's `search` is asked, from `limits`, or the default. */
    searchDelay: number | undefined;
    apiRef: Ref<MediaManagerApi> | undefined;
    /** What's selected, when the app keeps it. */
    value: readonly MediaChoice[] | undefined;
    /** What's selected as it mounts, while it doesn't. */
    defaultValue: readonly MediaChoice[] | undefined;
    /** Told what's selected, as it changes. */
    onChange: ((choices: MediaChoice[]) => void) | undefined;
    /** The app's backend's errors, for the picks and their forms, as the app passed them. */
    errors: FieldErrors;
    /** Where a pick's own errors are in `errors`, about it as a whole. */
    choiceErrorKey: ((params: PropertyErrorKeyParams) => string | readonly string[]) | undefined;
    propertiesCache: PropertiesCache;
    /** The app's own states, drawn in their boxes in place of the media manager's (`slots`). */
    slots: MediaManagerSlots;
    /** The app's attributes for the media manager's parts (`slotProps`). */
    slotProps: MediaManagerSlotProps;
}

/**
 * An asset selected, by the id of the library it was picked in, as it was listed when it was picked,
 * with what the app's form holds for this use of it: `NO_VALUES` until it's changed, for the form's
 * defaults, and the groups it was picked among, unknown for one the app gave.
 */
interface Pick {
    sectionId: string;
    asset: FileEntry;
    values: Record<string, unknown>;
    trail?: readonly FileEntry[];
}

/**
 * The groups a library is open at, gone into from its root, for the root and the adapter they were
 * walked from, as ids mean nothing under another of either.
 */
interface OpenLevel {
    rootId: string;
    adapter: FileAdapter;
    trail: readonly FileEntry[];
}

/**
 * Who takes the focus as a level shows: the group left, or with none, the first thing in it, once the
 * level it was asked for (`key`) shows, which an app keeping the location may pass back later.
 */
interface LevelFocus {
    key: string;
    groupId: string | null;
    /** Whether it had to wait for the listing, when the user may have gone on elsewhere. */
    waited: boolean;
}

interface GroupHeaderProps {
    draw: (group: FileEntry, section: MediaSection) => ReactNode;
    group: FileEntry;
    section: MediaSection;
}

/**
 * What's selected, in every library, in the order set, which is the order it's handed over in,
 * and the last asset picked without Shift, where a Shift-click's range starts in its library.
 */
type Picks = PicksState<Pick, { sectionId: string; id: string }>;

/** The asset shown in the library's place, by its library's id, as it was when it was opened. */
interface Viewing {
    sectionId: string;
    entry: FileEntry;
    /** Whether it's the group that was open, opened from inside it, so going back goes back in. */
    fromInside?: boolean;
    /** The groups it's in, from the library's root, as it was opened; without it, those open. */
    among?: readonly FileEntry[];
}

/**
 * Files given to a library, as checked before they're sent, and what it asks of them. Its `key` is its
 * own, so what another batch's form held doesn't carry over to this one.
 */
interface UploadStep {
    key: number;
    sectionId: string;
    /** The level they go into, as it was when they were given; for a replacement, the one its asset is in. */
    into: { id: string; name: string };
    /** That level's group, `null` at the library's root, which folders given are made groups in. */
    holder: FileEntry | null;
    check: MediaUploadCheck;
    form: MediaUploadForm | null;
    /** The asset shown whose file the one given is to take the place of, over its view; none for an upload. */
    replaces?: Replacing;
    /** The asset shown, and the part of it the files given go into, over its view; none for an upload. */
    part?: PartTarget;
}

/** An asset whose file is to be replaced, as it was asked for from its view, with the groups it's at. */
interface Replacing {
    sectionId: string;
    entry: FileEntry;
    among: readonly FileEntry[];
}

/**
 * An asset files are to go into a part of, as it was asked for from a property in its view
 * (`PropertyDefinition.upload`), with the groups it's at.
 */
interface PartTarget extends Replacing {
    /** The part's name, handed to `uploadPart`. */
    part: string;
    /** The property's label, for the step, the panel's row and what's said. */
    label: string;
    upload: PropertyUpload;
}

/** An asset of a library being asked what's to be made of it, with what can be asked as it opened. */
interface ProcessStep {
    sectionId: string;
    entry: FileEntry;
    form: MediaProcessForm;
}

/**
 * Assets or groups being asked where they go, by their library's id, as they were when that opened: the
 * one shown in the library's place, or what's selected while browsing, of the level it was asked at.
 */
interface MoveStep {
    sectionId: string;
    entries: FileEntry[];
    /** The level what's selected was asked about at; none for the one shown. */
    levelKey?: string;
    /** Whether it opens at the list of libraries, their own having nowhere else for them to go. */
    atLibraries: boolean;
}

/**
 * What's selected while browsing, its fields being changed together, of the level it was asked at, as
 * it was then, with the fields it offered.
 */
interface FieldsEdit {
    sectionId: string;
    levelKey: string;
    entries: FileEntry[];
    groups: PropertyDefinitionGroup[];
}

/** What's selected while browsing, being asked about before it's deleted, of the level it was asked at. */
interface DeleteAsk {
    levelKey: string;
    /** By the folder each is in, as the adapter takes entries sharing one. */
    groups: FileEntry[][];
}

/** Entries of one folder, which a move or a delete hands the adapter together, with the groups that folder is at. */
interface FolderPart {
    among: readonly FileEntry[];
    source: FolderRef;
    entries: FileEntry[];
}

/** A group being edited in its details, by its library's id, with its form as it opened. */
interface EditStep {
    sectionId: string;
    entry: FileEntry;
    form: MediaGroupForm;
}

/** Entries of one folder to be moved, with the library they're listed in. */
interface MovePart extends FolderPart {
    from: MediaSection;
}

/**
 * Where a move under way is taking its assets or groups: the library they go into, the one they were in
 * or another, by its id, and the groups open there; with the id of the one they were in (`fromId`), and
 * the groups they were in there. Both follow what other moves take elsewhere, for it to be tried again.
 */
interface MovePlace {
    fromId: string;
    fromTrail: readonly FileEntry[];
    sectionId: string;
    trail: readonly FileEntry[];
    /** Either is gone, or somewhere not known, or under an id not known, so it isn't tried again. */
    lost?: boolean;
    /** What it was sent with, a move a folder they were in, which are told of together. */
    batch: MoveBatch;
}

/**
 * The moves sent off together, a folder's entries each, as a search's results may be in several: how
 * many entries they take, how many of them haven't ended, and what's gone so far, each with what it is
 * now when that's known. What's done is said once, as the last of them ends.
 */
interface MoveBatch {
    count: number;
    waiting: number;
    went: { entry: FileEntry; now: FileEntry | undefined }[];
}

/** What a finished move says over the library, with the level it went into, for Show, and what went. */
interface MoveNotice extends Notice {
    adapter: FileAdapter;
    place: MovePlace;
    /** The id of the folder it went into, the library's root by its own. */
    targetId: string;
    /** What went, as it is now, where the adapter said. */
    entries: readonly FileEntry[];
}

/** Where an upload went: its library, and the root or group in it, with the groups on the way there. */
interface UploadLevel {
    sectionId: string;
    folderId: string;
    trail: readonly FileEntry[];
    /**
     * Where it is, once done, when its adapter said more than its entry: that the backend had it
     * already, or put it in another group.
     */
    placed?: UploadPlace;
    /**
     * A move since took it, or what it went into, somewhere not known, or under an id not known, so
     * it's neither shown nor tried again.
     */
    lost?: boolean;
}

/**
 * A file just uploaded into a library, by its entry's id, waiting to be listed there: until it is,
 * its tile stands in for it, and while the app takes a choice, it's then selected. One the adapter
 * said is in another group (`placed`) isn't waited for, as that level's listing has it.
 */
interface Arrival {
    key: number;
    uploadId: number;
    sectionId: string;
    entryId: string;
    placed?: UploadPlace;
}

/**
 * The asset or group an upload is about, rather than the level it went into: the asset whose file it
 * replaces, or goes into a part of, the one the backend had already or put elsewhere, or the group made
 * of a folder.
 */
const subjectOf = (upload: UploadItem, { placed }: UploadLevel) =>
    upload.kind === "folder" ? upload.entry : (upload.replaces ?? upload.partOf?.entry ?? placed?.entry);

/**
 * The level an asset whose file is replaced, or files go into a part of, is at, which the panel's row
 * names and is listed again.
 */
const levelOfReplaced = ({ among }: Replacing, library: MediaSection) => ({
    id: among.at(-1)?.id ?? library.rootId,
    name: among.at(-1)?.name ?? library.label,
});

const NO_ENTRIES: FileEntry[] = [];
const NO_PART_UPLOADS: readonly FileUploadItem[] = [];
const NO_IDS: ReadonlySet<string> = new Set();
const NO_IDENTITIES: ReadonlyMap<string, string> = new Map();
const NO_PICKS: Picks = { items: [], anchor: null };
const NO_VALUES: Record<string, unknown> = {};
const NO_ERROR_KEYS: readonly string[] = [];
const NO_FOLDER_IDS: readonly string[] = [];
const NO_FIELDS: PropertyDefinitionGroup[] = [];
// The choices made from a pick's form's defaults, nothing being changed yet, so what's made from them
// again is too, and they go on following the form.
const DEFAULTED = new WeakSet<MediaChoice>();
const NO_TRAIL: readonly FileEntry[] = [];
const NO_LEVELS: Readonly<Record<string, OpenLevel>> = {};
const NO_PREVIEWERS: readonly FilePreviewer[] = [];
const NO_LAYOUTS: MediaLayouts = {};
// What's offered with no library to show.
const NO_SECTION_LAYOUTS: readonly MediaLayout[] = ["grid"];
const NO_ARRIVALS: readonly Arrival[] = [];
const NO_UPLOADS: readonly UploadItem[] = [];
const NO_UPLOAD_LEVELS: ReadonlyMap<number, UploadLevel> = new Map();
const NO_HOLDS: ReadonlyMap<string, AssetHold> = new Map();
const NO_CHOICES: readonly MediaChoice[] = [];
const NO_ACTIONS: readonly ToolbarGroup[] = [];
// Files dragged in from outside are the panel's to take, a group taking none of them.
const NO_UPLOADS_INTO = () => undefined;
// The drawer's backdrop while something is dragged, so what's under it can still be dropped on.
const PASS_THROUGH: CSSProperties = { pointerEvents: "none" };
// The steps of the path, as places what's dragged can be dropped, apart from any group's id.
const LEVEL_KEY = "\u0000level:";

/** How long a file just uploaded is waited for in its library's listing, in ms. */
const ARRIVAL_WAIT = 10_000;
// Stands in for a library while there's none, so the listing's hook has one to not list.
const NO_SECTION: MediaSection = { id: "", label: "", rootId: "", kind: "image" };

const pickOf = (choice: MediaChoice): Pick => ({
    sectionId: choice.section.id,
    asset: choice.asset,
    values: DEFAULTED.has(choice) ? NO_VALUES : (choice.values ?? NO_VALUES),
    trail: choice.trail,
});

// The same format as `choiceKey`, so a pick can be found among the choices made from it.
const pickKey = ({ sectionId, asset }: Pick) => `${sectionId}\u0000${asset.id}`;

/** Whether two picks are one to the app, which a new listing's entry for the asset doesn't change. */
const sameToApp = (a: Pick, b: Pick) => pickKey(a) === pickKey(b) && a.values === b.values;

/**
 * The picks the app's list means. A choice says where it was picked; one the app made without that
 * takes it from what's known, or has no known level. One it made or copied has its values count as
 * changed, as nothing says they were the form's defaults.
 */
const picksGiven = (list: readonly MediaChoice[], known: readonly Pick[]) =>
    list.map((choice) => {
        const pick = pickOf(choice);

        return pick.trail ? pick : { ...pick, trail: known.find((item) => pickKey(item) === pickKey(pick))?.trail };
    });

/**
 * A choice as the app is handed it, its values its own, as what a form's defaults gave may be one
 * object, the form's. It's known for what it is if the app hands it back as `value`.
 */
const handedCopy = (choice: MediaChoice): MediaChoice => {
    const copy = { ...choice, values: { ...choice.values } };

    if (DEFAULTED.has(choice)) {
        DEFAULTED.add(copy);
    }

    return copy;
};

const isGroup = (entry: FileEntry) => entry.kind === "folder";

/** Whether two ways through a library are the same groups, by their ids and names. */
const sameTrail = (a: readonly FileEntry[] | undefined, b: readonly FileEntry[] | undefined) =>
    a === b ||
    (!!a &&
        !!b &&
        a.length === b.length &&
        a.every((group, index) => group.id === b[index].id && group.name === b[index].name));

/** Whether two locations are the same place, as the app would see it, which telling it again would not change. */
const sameLocation = (a: MediaLocation | null, b: MediaLocation | null) =>
    a === b || (!!a && !!b && a.sectionId === b.sectionId && sameTrail(a.trail, b.trail));

/**
 * Whether two things shown in a library's place are the same: the same entry, as listed, so one saved
 * since, as a group edited, takes its place, among the same groups.
 */
const sameViewed = (a: MediaViewed | null, b: MediaViewed | null) =>
    a === b || (!!a && !!b && a.sectionId === b.sectionId && a.entry === b.entry && sameTrail(a.trail, b.trail));

/**
 * A way through a library as the app gave it, each group the fullest entry known of it: one of those
 * walked or asked for, which an app rebuilding the location from ids and names, as from a URL, lacks.
 */
const fullestTrail = (given: readonly FileEntry[], ...known: (readonly FileEntry[] | undefined)[]) =>
    given.map((group) => {
        for (const trail of known) {
            const fuller = trail?.find(({ id }) => id === group.id);

            if (fuller) {
                return fuller;
            }
        }

        return group;
    });

/** What the app draws above a group's contents, as a component of its own, so it may use hooks. */
const GroupHeader = ({ draw, group, section }: GroupHeaderProps) => draw(group, section);

/** Everything inside the media manager's root, below the contexts it provides. */
const MediaFrame = ({
    groups,
    adapter,
    multiple,
    maxChoices,
    canSelect,
    selectGroups,
    actions,
    disableDrag,
    filtersVariant,
    onChoose,
    pickForm,
    properties,
    previewers = NO_PREVIEWERS,
    renderAsset,
    renderGroup,
    groupHeader,
    layout: layoutProp,
    defaultLayout = NO_LAYOUTS,
    onLayoutChange,
    location: locationProp,
    defaultLocation,
    onLocationChange,
    viewed: viewedProp,
    defaultViewed,
    onViewedChange,
    search: searchProp,
    defaultSearch,
    onSearchChange,
    uploadLimit,
    transferLimit,
    searchDelay,
    apiRef,
    value,
    defaultValue,
    onChange,
    errors,
    choiceErrorKey,
    propertiesCache,
    slots,
    slotProps,
}: MediaFrameProps) => {
    const { text, describeAccepted, foldLetters, compareNames, formatNumber, formatPercent } = useLocale();
    const sections = useMemo(() => groups.flatMap((group) => group.sections), [groups]);
    const sectionsById = useMemo(() => new Map(sections.map((item) => [item.id, item])), [sections]);
    // Where it is, which the app may keep: the library shown and the groups gone into in it, or null
    // for the first library's root. Each change says why, which `goTo` sets as it asks for it.
    const changeReason = useRef<MediaLocationChangeReason>("navigate");
    const [location, setLocation] = useSetting<MediaLocation | null>({
        name: "location",
        component: "MediaManager",
        value: locationProp,
        defaultValue: defaultLocation ?? null,
        onChange: (next) => next && onLocationChange?.(next, changeReason.current),
        equal: sameLocation,
    });
    // A location in a library that isn't there shows the first library's root, until it's replaced.
    const placed = location && sectionsById.has(location.sectionId) ? location : null;
    const section = (placed && sectionsById.get(placed.sectionId)) || sections[0];
    const sectionAdapter = section?.adapter ?? adapter;
    const several = sections.length > 1;
    // Each library stays at the group it was left at, going by the root and the adapter it was walked
    // from, as an app may change either: the location says where the one shown is, and each other's is
    // remembered while mounted, to go back to.
    const [levels, setLevels] = useState(NO_LEVELS);
    // The location last asked for, whose groups are the fullest known of them should the app hand back
    // only their ids and names.
    const askedLocation = useRef<MediaLocation | null>(null);
    const [recorded, setRecorded] = useState<MediaLocation | null>(null);

    // A new location is remembered as its library's level, as it's shown, with the root and the adapter
    // it's shown under, each group the fullest entry known of it.
    if (placed && section && !sameLocation(placed, recorded)) {
        setRecorded(placed);
        setLevels((previous) => {
            const memo = previous[section.id];
            const fits = !!memo && memo.rootId === section.rootId && memo.adapter === sectionAdapter;

            return fits && sameTrail(memo.trail, placed.trail)
                ? previous
                : {
                      ...previous,
                      [section.id]: {
                          rootId: section.rootId,
                          adapter: sectionAdapter,
                          trail: fullestTrail(
                              placed.trail,
                              askedLocation.current?.sectionId === section.id ? askedLocation.current.trail : undefined,
                              fits ? memo.trail : undefined,
                          ),
                      },
                  };
        });
    }

    const kept = placed && section && levels[section.id];
    const trail = kept && kept.rootId === section.rootId && kept.adapter === sectionAdapter ? kept.trail : NO_TRAIL;
    const openGroup = trail.at(-1);
    const inGroup = !!openGroup;
    const folderId = openGroup?.id ?? section?.rootId ?? "";
    const levelName = openGroup?.name ?? section?.label ?? "";
    const levelKey = `${section?.id}/${folderId}`;
    const { state, reload } = useFolder(section ?? NO_SECTION, folderId, !!section, true);
    // Whether the app takes a pick at all, which Choose finishing or not doesn't change.
    const choosing = !!onChoose || !!onChange || value !== undefined || defaultValue !== undefined;
    // Limits are on what's chosen, so they're nothing while the media manager is only looked through.
    const limit = choosing && multiple ? (countLimit(maxChoices, 1) ?? Infinity) : Infinity;
    const rule = choosing ? canSelect : undefined;
    // Browsing, what's selected is for acting on in place, as a file manager's is: moved, deleted, dragged
    // and handed to the app's actions, rather than picked.
    const browsing = !choosing;
    const { announcement, announce } = useAnnouncer();

    const {
        search: searchValue,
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
    } = useMediaSearch({
        component: "MediaManager",
        value: searchProp,
        defaultValue: defaultSearch,
        onChange: onSearchChange,
    });
    // The library's filters at the level open, part of the search, in a card from the header's button.
    const levelFilters = useLevelFilters({
        section,
        adapter: sectionAdapter,
        group: openGroup ?? null,
        values: searchFilters,
        setValues: setFilters,
    });
    // Each time something here changes the backend, which a search through it is asked again after.
    const [changes, setChanges] = useState(0);
    const search = useLevelSearch(
        section,
        sectionAdapter,
        folderId,
        query,
        changes,
        searchDelay,
        levelFilters.filters,
        levelFilters.filtered,
    );
    // What a search found that's been deleted or moved, gone at once until it's answered again.
    const [goneHits, setGoneHits] = useState<ReadonlySet<string>>(NO_IDS);

    useEffect(() => setGoneHits(NO_IDS), [search.hits]);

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
    const choicesOfRef = useRef<(items: readonly Pick[], landed?: ReadonlySet<string>) => MediaChoice[]>(() => []);
    // The picks moves that have just ended took elsewhere, by their keys there, until the next render, as
    // the app is told of what's selected by the listings from before them.
    const landedRef = useRef(NO_IDS);
    const { picks, setPicks, dropGone } = usePicks<Pick, NonNullable<Picks["anchor"]>, MediaChoice>({
        component: "MediaManager",
        value,
        defaultValue,
        onChange,
        given: picksGiven,
        told: (items) => choicesOfRef.current(items, landedRef.current).map(handedCopy),
        sameItem: sameToApp,
        keyOf: pickKey,
    });
    // What's shown in the library's place, which the app may keep, and whether it's the group that was
    // open, opened from inside it, which is the media manager's own.
    const [viewedValue, setViewedValue] = useSetting<MediaViewed | null>({
        name: "viewed",
        component: "MediaManager",
        value: viewedProp,
        defaultValue: defaultViewed ?? null,
        onChange: onViewedChange,
        equal: sameViewed,
    });
    const [insideOf, setInsideOf] = useState<string | null>(null);
    const viewing = useMemo<Viewing | null>(
        () =>
            viewedValue && {
                sectionId: viewedValue.sectionId,
                entry: viewedValue.entry,
                among: viewedValue.trail,
                fromInside: insideOf === viewedValue.entry.id,
            },
        [viewedValue, insideOf],
    );
    // Shows something in a library's place, among the groups it's in, or nothing.
    const setViewing = useCallback(
        (next: (Viewing & { among: readonly FileEntry[] }) | null) => {
            setInsideOf(next?.fromInside ? next.entry.id : null);
            setViewedValue(next && { sectionId: next.sectionId, entry: next.entry, trail: next.among });
        },
        [setViewedValue],
    );
    // What's been deleted or moved from the level open, gone from it at once. Only from that level, as
    // what was moved may keep its id where it went, which the user may open before this one is listed again.
    const [levelGone, setLevelGone] = useState({ levelKey, ids: NO_IDS });
    const deletedIds = levelGone.levelKey === levelKey ? levelGone.ids : NO_IDS;
    const dropFromLevel = useCallback(
        (ids: Iterable<string>) =>
            setLevelGone((previous) => ({
                levelKey,
                ids: new Set([...(previous.levelKey === levelKey ? previous.ids : NO_IDS), ...ids]),
            })),
        [levelKey],
    );
    // What picks a move took to another library, or gave another id, are known by, by their keys now: what
    // they were known by before, so what goes by it (their place among the errors, their details open,
    // their row's focus) stays with them.
    const [identities, setIdentities] = useState(NO_IDENTITIES);
    const identityCount = useRef(0);
    const identityOf = useCallback(
        (choice: MediaChoice) => identities.get(choiceKey(choice)) ?? choiceKey(choice),
        [identities],
    );
    // The order the app was last handed the picks in, at Choose, by what they're known by
    // (`identityOf`), which the keys of the errors its backend answers go by.
    const [handedOrder, setHandedOrder] = useState<readonly string[] | null>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    // The library in it, under what covers it and apart from what's laid over it.
    const libraryRef = useRef<HTMLDivElement>(null);
    // The grid of the level shown, which focuses an asset wherever it is, rendered or not.
    const gridRef = useRef<MediaGridHandle>(null);
    // The asset the view went back from, whose tile takes the focus back.
    const backFromRef = useRef<string | null>(null);
    const deletedAtRef = useRef<number | null>(null);
    const levelFocusRef = useRef<LevelFocus | null>(null);
    const groupDetailsRef = useRef<HTMLButtonElement>(null);
    // Going back into a group from its details, which gives the focus back to the button they opened from.
    const backInsideRef = useRef(false);
    // The level a new group's name is being asked at, the button asking it, and the group just made,
    // whose tile takes the focus once it's listed, with no details to open.
    const [creatingAt, setCreatingAt] = useState<string | null>(null);
    const newGroupRef = useRef<HTMLButtonElement>(null);
    const createdRef = useRef<string | null>(null);
    const { store } = useData();
    // Moves run in the background, as the file manager's do, whose queue and panel these are.
    const [moveStep, setMoveStep] = useState<MoveStep | null>(null);
    const [fieldsEdit, setFieldsEdit] = useState<FieldsEdit | null>(null);
    const [editStep, setEditStep] = useState<EditStep | null>(null);
    const movePlaces = useRef(new Map<number, MovePlace>());
    const moveEnded = useRef<TransferEnded | null>(null);
    // What the last finished move did, over the library for a while.
    const [moveNotice, setMoveNotice] = useState<MoveNotice | null>(null);
    const closeMoveNotice = useCallback(() => setMoveNotice(null), []);
    // It goes with what it says, or where that went, deleted, moved on or saved as something else since.
    const dropMoveNotice = useCallback(
        (served: FileAdapter, ids: ReadonlySet<string>) =>
            setMoveNotice((shown) =>
                shown &&
                shown.adapter === served &&
                [...shown.place.trail, ...shown.entries].some(({ id }) => ids.has(id))
                    ? null
                    : shown,
            ),
        [],
    );
    const transfers = useTransferQueue(
        (item, outcome, items, made) => moveEnded.current?.(item, outcome, items, made),
        text,
    );

    useLayoutEffect(() => transfers.queue.setMaxActive(transferLimit), [transfers.queue, transferLimit]);

    // What's on its way elsewhere is gone from where it was, until it's back should it not go.
    const movingIds = useMemo(() => {
        const moving = transfers.items.filter(
            (item) => item.adapter === sectionAdapter && (item.status === "queued" || item.status === "running"),
        );

        return moving.length > 0 ? new Set(moving.flatMap((item) => item.entries.map(({ id }) => id))) : NO_IDS;
    }, [transfers.items, sectionAdapter]);

    // Uploading: the step before files are sent, files dragged over the library, the level each
    // upload went into, by its id, and what's just arrived, waiting to be listed.
    const [uploadStep, setUploadStep] = useState<UploadStep | null>(null);
    const uploadStepCount = useRef(0);
    const [uploadLevels, setUploadLevels] = useState(NO_UPLOAD_LEVELS);
    const [arrivals, setArrivals] = useState(NO_ARRIVALS);
    const arrivedRef = useRef(new Set<number>());
    const arrivalCount = useRef(0);
    const pickerRef = useRef<HTMLInputElement>(null);
    // The browser's folder picker, a file input of its own, as it can't take files and folders at once.
    const folderPickerRef = useRef<HTMLInputElement>(null);
    const foldersPickable = usePicksFolders();
    const uploadButtonRef = useRef<HTMLButtonElement>(null);
    // The file picker for a file to take an asset's place, and the asset it was opened for.
    const replacePickerRef = useRef<HTMLInputElement>(null);
    const replaceTarget = useRef<Replacing | null>(null);
    const partPickerRef = useRef<HTMLInputElement>(null);
    const partTarget = useRef<PartTarget | null>(null);
    const [processStep, setProcessStep] = useState<ProcessStep | null>(null);

    const { chosenOverlay, setChosenOverlay, docked, frameRef, chosenRef, openerRef, closeChosen } =
        useChosenColumn(choosing);
    // The card of the level's filters, folding away as the frame is pressed outside it, or the dialog
    // of them over the frame, as the form or the app says.
    const modalFilters = (levelFilters.form?.variant ?? filtersVariant) === "dialog";
    const filtersPanel = useFiltersPanel({
        filters: levelFilters,
        levelKey: levelKey,
        query,
        fieldOpen,
        modal: modalFilters,
        frameRef,
        stopSearching,
    });

    // The libraries: docked where there's room, or a drawer while opened.
    const [librariesOpen, setLibrariesOpen] = useState(false);
    // Whether the drawer was opened by a drag resting on its button, and goes again with that drag.
    const [librariesForDrag, setLibrariesForDrag] = useState(false);
    const librariesRef = useRef<HTMLElement>(null);
    const librariesOpenerRef = useRef<HTMLButtonElement>(null);

    // Closes the drawer as the libraries dock, so narrowing again doesn't bring it back unasked.
    useEffect(() => {
        const frame = frameRef.current;
        const list = librariesRef.current;

        if (!frame || !list) {
            return;
        }

        const observer = new ResizeObserver(() => {
            if (!overlays(list)) {
                setLibrariesOpen(false);
            }
        });

        observer.observe(frame);

        return () => observer.disconnect();
    }, [several]);

    // The drawer takes the focus as it opens, on the library shown, but for one opened for a drag.
    useEffect(() => {
        const list = librariesRef.current;

        if (librariesOpen && !librariesForDrag && list) {
            (list.querySelector<HTMLElement>('[aria-current="page"]') ?? list).focus();
        }
    }, [librariesOpen, librariesForDrag]);

    // What the open level holds, as its adapter lists it: inside a group, in the backend's order, as an
    // album's tracks have theirs; at the root, the newest first. Groups aren't put first, so one coming
    // on a later page doesn't jump.
    const level = useMemo(() => {
        const shown = (state?.entries ?? NO_ENTRIES).filter(
            (entry) => !isHidden(entry) && !deletedIds.has(entry.id) && !movingIds.has(entry.id),
        );

        return inGroup ? shown : shown.sort(byDate(compareNames));
    }, [state?.entries, deletedIds, movingIds, compareNames, inGroup]);

    // Its assets: they're all of the library's kind, so nothing is sorted into kinds here.
    const listed = useMemo(() => level.filter((entry) => !isGroup(entry)), [level]);

    // What the adapter's search found, in its order, but for what's since gone or on its way elsewhere.
    const found = useMemo(
        () => search.hits.map(({ entry }) => entry).filter(({ id }) => !goneHits.has(id) && !movingIds.has(id)),
        [search.hits, goneHits, movingIds],
    );

    // Assets just deleted are gone at once, until the listing comes back without them. Forgotten then,
    // as a backend whose ids are paths may give the id to a file uploaded later.
    useEffect(
        () => setLevelGone((previous) => (previous.ids.size > 0 ? { ...previous, ids: NO_IDS } : previous)),
        [state?.entries],
    );

    const sectionId = section?.id;

    // The same asset is the same wherever it's listed: from the same adapter, with the same id. Ids
    // are only unique within an adapter, so two adapters never share one.
    const adapterOf = useCallback((item: MediaSection) => item.adapter ?? adapter, [adapter]);

    // Where a library was left, under the root and the adapter it has now; its root otherwise.
    const rememberedTrail = useCallback(
        (target: MediaSection) => {
            const memo = levels[target.id];

            return memo && memo.rootId === target.rootId && memo.adapter === adapterOf(target) ? memo.trail : NO_TRAIL;
        },
        [levels, adapterOf],
    );

    // Goes somewhere, as the user or the media manager itself does, which the app keeping the location is
    // only asked for, and told why.
    const goTo = useCallback(
        (next: MediaLocation, reason: MediaLocationChangeReason = "navigate") => {
            askedLocation.current = next;
            changeReason.current = reason;
            setLocation(next);
            changeReason.current = "navigate";
        },
        [setLocation],
    );

    // A location in a library that's gone is replaced by the first library's root, and one in a library
    // now rooted elsewhere or served by another adapter by its root, as its groups lead nowhere there.
    // Once a location, so an app passing it again isn't asked again and again.
    const replacedLocation = useRef<MediaLocation | null>(null);

    useLayoutEffect(() => {
        if (!location || sections.length === 0 || replacedLocation.current === location) {
            return;
        }

        if (!sectionsById.has(location.sectionId)) {
            replacedLocation.current = location;
            goTo({ sectionId: sections[0].id, trail: NO_TRAIL }, "replace");
        } else if (location.trail.length > 0 && trail === NO_TRAIL) {
            replacedLocation.current = location;
            goTo({ sectionId: location.sectionId, trail: NO_TRAIL }, "replace");
        }
    }, [location, sections, sectionsById, trail, goTo]);

    // Uploads run in the background, a few at a time, while the user goes on; the libraries they
    // end in, every one on the adapter rooted there, are listed again.
    const relist = useCallback(
        (served: FileAdapter, folderIds: string[]) => {
            setChanges((count) => count + 1);
            sections.forEach((item) => {
                if (adapterOf(item) === served) {
                    store.relist(item.id, served, folderIds);
                }
            });
        },
        [sections, adapterOf, store],
    );

    // An asset done with being processed: every library on its adapter is listed again, as what it
    // has may have changed with it, and any other folders asked for.
    const relistAll = useCallback(
        (served: FileAdapter, others: readonly string[] = NO_FOLDER_IDS) =>
            relist(served, [
                ...others,
                ...sections
                    .filter((item) => adapterOf(item) === served)
                    .flatMap(({ id, rootId }) => {
                        const groupId = levels[id]?.trail.at(-1)?.id;

                        return groupId === undefined ? [rootId] : [rootId, groupId];
                    }),
            ]),
        [relist, sections, adapterOf, levels],
    );

    // Assets their listing says are being processed, in the library shown, among what its search found
    // and among the picks, each through its adapter, followed until they're done; a pick of the library
    // shown as it's listed.
    const processed = useMemo<FollowedAssets[]>(() => {
        const byAdapter = new Map<FileAdapter, Map<string, FileEntry>>();
        const assets = [...listed, ...found.filter((entry) => !isGroup(entry))];
        const listedIds = new Set(assets.map(({ id }) => id));
        const add = (served: FileAdapter, entry: FileEntry) => {
            if (entry.processing?.status === "processing") {
                byAdapter.set(served, (byAdapter.get(served) ?? new Map()).set(entry.id, entry));
            }
        };

        assets.forEach((entry) => add(sectionAdapter, entry));
        picks.items.forEach(({ sectionId: pickedIn, asset }) => {
            const from = sectionsById.get(pickedIn);
            const served = from && adapterOf(from);

            if (served && !(served === sectionAdapter && listedIds.has(asset.id))) {
                add(served, asset);
            }
        });

        return [...byAdapter].map(([served, entries]) => ({ adapter: served, entries: [...entries.values()] }));
    }, [listed, found, picks.items, sectionsById, adapterOf, sectionAdapter]);

    const { states: assetStates, forget: forgetStates } = useAssetStates(processed, relistAll);

    // The open level with what the backend has said since of its assets' processing.
    const leveled = useMemo(() => {
        const own = assetStates.get(sectionAdapter);

        return own ? level.map((entry) => withState(entry, own.get(entry.id))) : level;
    }, [level, assetStates, sectionAdapter]);

    const library = useMemo(() => leveled.filter((entry) => !isGroup(entry)), [leveled]);

    // Once the listing has caught up, what was said of its assets' processing is forgotten, so one
    // processed again later is followed afresh.
    useEffect(() => {
        if (state?.status === "ready") {
            forgetStates(
                sectionAdapter,
                listed.filter((entry) => !entry.processing).map(({ id }) => id),
            );
        }
    }, [state?.status, listed, sectionAdapter, forgetStates]);

    // And once the search has, for what it found elsewhere.
    useEffect(() => {
        if (search.on && search.status === "ready") {
            forgetStates(
                sectionAdapter,
                found.filter((entry) => !entry.processing).map(({ id }) => id),
            );
        }
    }, [search.on, search.status, found, sectionAdapter, forgetStates]);

    // A pick keeps its entry as last listed, so what's handed over while another library is shown has
    // what's been made of it since, and it's followed there as what it's listed as.
    useEffect(() => {
        const listedById = new Map([...found, ...level].map((entry) => [entry.id, entry]));

        setPicks((previous) => {
            let changed = false;
            const items = previous.items.map((item) => {
                const from = sectionsById.get(item.sectionId);
                const now = from && adapterOf(from) === sectionAdapter ? listedById.get(item.asset.id) : undefined;

                if (!now || now === item.asset) {
                    return item;
                }

                changed = true;

                return { ...item, asset: now };
            });

            return changed ? { ...previous, items } : previous;
        });
    }, [level, found, sectionsById, adapterOf, sectionAdapter]);

    const terms = useMemo(() => searchTerms(query, foldLetters), [query, foldLetters]);

    // What's shown: what the adapter's search found, or without one, the open level filtered by name.
    // It's what the grid's indexes go by, and the focus.
    const shownEntries = useMemo(() => {
        if (search.on) {
            const own = assetStates.get(sectionAdapter);

            return own ? found.map((entry) => withState(entry, own.get(entry.id))) : found;
        }

        return terms.length === 0 ? leveled : leveled.filter((entry) => holdsTerms(foldLetters(entry.name), terms));
    }, [search.on, found, assetStates, sectionAdapter, leveled, terms, foldLetters]);

    const shownAssets = useMemo(() => shownEntries.filter((entry) => !isGroup(entry)), [shownEntries]);
    const shownGroupIds = useMemo(
        () => new Set(shownEntries.filter(isGroup).map(({ id }) => id)),
        [shownEntries],
    );

    const order = useMemo(() => shownEntries.map(({ id }) => id), [shownEntries]);

    // Why assets shown can't be chosen now, by their ids: being processed, failed, or refused by
    // their library. They're shown and opened, but not selected.
    const assetHolds = useMemo(() => {
        if (!section) {
            return NO_HOLDS;
        }

        const held = new Map<string, AssetHold>();

        shownAssets.forEach((entry) => {
            const hold = holdOf(entry, section, { text, formatPercent });

            if (hold) {
                held.set(entry.id, hold);
            }
        });

        return held.size > 0 ? held : NO_HOLDS;
    }, [shownAssets, section, text, formatPercent]);

    // The backend's work on assets shown that can be chosen all the same, which their tiles show.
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

    const uploads = useUploadQueue(relist, text.keptBothName);

    useLayoutEffect(() => uploads.queue.setMaxActive(uploadLimit), [uploads.queue, uploadLimit]);

    // The assets of the open library whose files are being replaced or files sent into the parts of,
    // and the groups folders uploaded are filling, which their tiles and views show as its backend's work on one usable meanwhile is
    // shown, over it, as that's what's under way.
    const replacing = useMemo(
        () => uploadWorksOf(uploads.items, sectionAdapter, { text, formatPercent }),
        [uploads.items, sectionAdapter, text, formatPercent],
    );
    const shownWorks = useMemo(
        () => (replacing.size === 0 ? works : new Map([...works, ...replacing])),
        [works, replacing],
    );

    // Whether the open level can be changed, as far as its listing and the group's own entry say.
    const writable = allows("write", state?.permissions, openGroup?.permissions);

    // Whether the open level takes files: its library's adapter has `upload`, it isn't `readOnly` nor
    // refusing them (`acceptUploads`), and it could be listed and written to.
    const takesFiles =
        !!section && !!sectionAdapter.upload && takesUploads(section) && state?.status !== "error" && writable;

    // Whether a group can be made at the open level: its library says so, for this level, as an
    // adapter's `createFolder` alone doesn't say a library holds groups, it can be changed, and it could
    // be listed, its listing not saying it can't be written to.
    // A new group is asked of by the library's form, where its adapter takes what it holds, or else only
    // named, where its adapter makes one from a name.
    const newGroupForm = useMemo(
        () =>
            section?.groupForm && sectionAdapter.createGroup
                ? section.groupForm({ group: null, parent: openGroup ?? null })
                : null,
        [section, sectionAdapter, openGroup],
    );
    const createsGroups =
        !!section &&
        !!groupRule(section, openGroup ?? null) &&
        (!!newGroupForm || !!sectionAdapter.createFolder) &&
        !section.readOnly &&
        state?.status !== "error" &&
        writable;
    const creatingGroup = createsGroups && creatingAt === levelKey;
    // Whether folders given to the open level are made its groups: it takes files and makes groups, and
    // where a form makes them, it says what a folder makes (`fromFolder`), as a folder brings only a name.
    const takesFolders = takesFiles && createsGroups && (!newGroupForm || !!newGroupForm.fromFolder);
    // Its form is a step in the library's place; a name alone is asked above it.
    const formingGroup = creatingGroup && !!newGroupForm;

    // The app's form for a pick, its library's or else the media manager's, and whether there can be any.
    const formOf = useCallback(
        (asset: FileEntry, from: MediaSection) => pickFormOf(asset, from, pickForm),
        [pickForm],
    );
    const asksPicks = !!pickForm || sections.some((item) => item.pickForm);

    // What the app's form holds for a pick until it's changed.
    const defaultsOf = useCallback(
        (asset: FileEntry, from: MediaSection) => (formOf(asset, from)?.defaults as Record<string, unknown>) ?? NO_VALUES,
        [formOf],
    );

    // What picks are, as they are now: in a library that's gone, one goes; picked at the open level of the
    // open library, once that's listed, as it's listed now, and gone when it isn't any more; picked
    // anywhere else, as the open level lists it when it does, through the same adapter, or else as it
    // was picked. One the app gave has no known level, so it's only known to be gone from a library
    // whose root holds no groups, where it can only have been. One on its way elsewhere isn't listed
    // only for that, so it stays as it was, and one a move has just taken elsewhere (`landed`) is what the
    // move made of it, as the listing there is from before.
    const choicesOf = useCallback(
        (items: readonly Pick[], landed = NO_IDS): MediaChoice[] => {
            // Groups too, as one may be picked.
            const listedById = state?.status === "ready" ? new Map(leveled.map((entry) => [entry.id, entry])) : undefined;
            const flat = !inGroup && library.length === leveled.length;

            return items.flatMap((pick) => {
                const { sectionId: pickedIn, asset, values, trail: pickedAmong } = pick;
                const from = sectionsById.get(pickedIn);

                if (!from) {
                    return [];
                }

                const served = adapterOf(from);
                const listedNow = listedById && served === sectionAdapter ? listedById.get(asset.id) : undefined;
                const atOpenLevel =
                    pickedIn === sectionId && (pickedAmong ? (pickedAmong.at(-1)?.id ?? from.rootId) === folderId : flat);
                const now = landed.has(pickKey(pick))
                    ? asset
                    : listedById && atOpenLevel && !(served === sectionAdapter && movingIds.has(asset.id))
                      ? listedNow
                      : (listedNow ?? withState(asset, assetStates.get(served)?.get(asset.id)));

                if (!now) {
                    return [];
                }

                const choice = {
                    asset: now,
                    section: from,
                    values: values === NO_VALUES ? defaultsOf(now, from) : values,
                    trail: pickedAmong,
                };

                if (values === NO_VALUES) {
                    DEFAULTED.add(choice);
                }

                return [choice];
            });
        },
        [
            sectionsById,
            state?.status,
            library,
            leveled,
            inGroup,
            folderId,
            sectionId,
            adapterOf,
            sectionAdapter,
            assetStates,
            defaultsOf,
            movingIds,
        ],
    );

    const choices = useMemo(() => choicesOf(picks.items), [choicesOf, picks.items]);

    useLayoutEffect(() => {
        choicesOfRef.current = choicesOf;
        landedRef.current = NO_IDS;
    });

    // What's found to be gone, its library or its listing no longer having it, is taken out and told,
    // so the app isn't left holding a pick nothing shows. A listing still loading finds nothing gone.
    useEffect(() => {
        const shown = new Set(choices.map(choiceKey));

        dropGone(picks.items.map(pickKey).filter((key) => !shown.has(key)));
    }, [choices, picks.items, dropGone]);

    // Until the app has been handed any, as with errors for the picks it gave as `defaultValue`, the
    // order of the picks as the errors came.
    const [errorsCame, setErrorsCame] = useState(() => ({ errors, order: choices.map(identityOf) }));

    if (errorsCame.errors !== errors) {
        setErrorsCame({ errors, order: choices.map(identityOf) });
    }

    // Each pick's place in the order the errors' keys go by, by what it's known by, so its errors stay
    // with it as it's put elsewhere in the order, or moved to another library; one added since has none.
    const errorsOrder = handedOrder ?? errorsCame.order;
    const errorPlaces = useMemo(() => new Map(errorsOrder.map((key, place) => [key, place])), [errorsOrder]);

    // Hands the picks to the app, keeping the order they went in, each with its values to itself.
    const handOver = useCallback(
        (handed: MediaChoice[]) => {
            setHandedOrder(handed.map(identityOf));
            onChoose?.(handed.map(handedCopy));
        },
        [onChoose, identityOf],
    );

    // What a pick's form is drawn from and its functions read: its errors, found by its place in the
    // order the app was handed the picks in. One added since has none, as the backend never saw it,
    // and its place now.
    const pickState = useCallback(
        (choice: MediaChoice, index: number, all: readonly MediaChoice[]) => {
            const place = errorPlaces.get(identityOf(choice));

            return {
                asset: choice.asset,
                section: choice.section,
                adapter: adapterOf(choice.section),
                values: choice.values,
                errors: place === undefined ? NO_ERRORS : errors,
                index: place ?? index,
                choices: all,
            };
        },
        [errorPlaces, identityOf, errors, adapterOf],
    );

    // Why a pick's form isn't ready, by its `ready`; nothing once it is.
    const unfilledOf = useCallback(
        (choice: MediaChoice, index: number, all: readonly MediaChoice[]): AssetHold | undefined => {
            const answer = formOf(choice.asset, choice.section)?.ready?.(pickState(choice, index, all)) ?? true;

            return answer === true
                ? undefined
                : { status: "unfilled", text: typeof answer === "string" && answer ? answer : text.mediaChoiceUnfilled };
        },
        [formOf, pickState, text],
    );

    // Why the app's `canSelect` refuses an asset beside those picked, given the groups it's in, unknown
    // for a pick the app gave without them; nothing when it allows it.
    const refusalOf = useCallback(
        (
            asset: FileEntry,
            from: MediaSection,
            picked: readonly MediaChoice[],
            among: readonly FileEntry[] | undefined,
        ): AssetHold | undefined => {
            const allowed = rule?.(asset, from, picked, among) ?? true;

            return allowed === true
                ? undefined
                : { status: "refused", text: typeof allowed === "string" && allowed ? allowed : text.mediaUnavailable };
        },
        [rule, text],
    );

    const full = choices.length >= limit;
    const sayFull = useCallback(() => announce(text.mediaChoicesFull), [announce, text]);

    // Those of `assets` that can join `picked`, in their order, each asked with those before it, and
    // whether the limit left some out, which is said, as no tile says it.
    const fitting = useCallback(
        (
            assets: readonly FileEntry[],
            from: MediaSection,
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

                if (!refusalOf(asset, from, growing, among)) {
                    fit.push(asset);
                    growing.push({ asset, section: from, values: defaultsOf(asset, from), trail: among });
                }
            }

            return { fit, cut: false };
        },
        [limit, refusalOf, defaultsOf, placeOf],
    );

    // Why an asset that isn't selected can't be added now, for its view: the app's rule, or no room.
    const refusedNow = useCallback(
        (asset: FileEntry, from: MediaSection, among: readonly FileEntry[]): AssetHold | undefined =>
            refusalOf(asset, from, multiple ? choices : NO_CHOICES, among) ??
            (full ? { status: "refused", text: text.mediaChoicesFull } : undefined),
        [refusalOf, multiple, choices, full, text],
    );

    // One at a time with nothing selected, the column has nothing to show, so it's left out.
    const chosenEmpty = !multiple && choices.length === 0;

    // Whether a pick is of an asset the open library could list, through its adapter.
    const inOpen = useCallback(
        (choice: MediaChoice) => adapterOf(choice.section) === sectionAdapter,
        [adapterOf, sectionAdapter],
    );

    // The open library's share of it, which its grid shows selected: what was picked through its
    // adapter, in whichever library.
    const selectedIds = useMemo(
        () => new Set(choices.filter(inOpen).map(({ asset }) => asset.id)),
        [choices, inOpen],
    );

    // While browsing, what's selected of what's shown, in the order shown: what the selection bar, Move
    // to…, Delete and a drag act on.
    const shownSelected = useMemo(
        () => (browsing ? shownEntries.filter(({ id }) => selectedIds.has(id)) : NO_ENTRIES),
        [browsing, shownEntries, selectedIds],
    );
    // A touch screen's selection mode while browsing, by the level a long-press started it at: every tap
    // adds or takes out, until nothing there is selected or another level shows.
    const [selectingAt, setSelectingAt] = useState<string | null>(null);

    if (selectingAt !== null && (selectingAt !== levelKey || shownSelected.length === 0)) {
        setSelectingAt(null);
    }

    const selecting = selectingAt === levelKey && shownSelected.length > 0;

    // The groups shown that can be selected, while the app takes them, or while browsing, every one, by
    // its check, as a click goes in.
    const groupPicks = useMemo(
        () =>
            browsing
                ? { ...NO_GROUP_PICKS, checks: shownGroupIds }
                : choosing && selectGroups && section
                ? groupPicksOf(
                      shownEntries.filter(isGroup),
                      section,
                      selectedIds,
                      rule && ((group) => rule(group, section, multiple ? choices : NO_CHOICES, placeOf(group.id))),
                  )
                : NO_GROUP_PICKS,
        [browsing, shownGroupIds, choosing, selectGroups, section, shownEntries, selectedIds, rule, multiple, choices, placeOf],
    );

    // Why assets shown can't be added now: as above, or refused by the app's rule beside those picked,
    // one at a time none, as it would replace them. Those selected already stay as they are, as they
    // can be taken out, and their rows say it.
    const holds = useMemo(() => {
        if (!section || (!rule && groupPicks.refusals.size === 0)) {
            return assetHolds;
        }

        const held = new Map([...assetHolds, ...groupPicks.refusals]);

        shownAssets.forEach((entry) => {
            if (rule && !held.has(entry.id) && !selectedIds.has(entry.id)) {
                const refusal = refusalOf(entry, section, multiple ? choices : NO_CHOICES, placeOf(entry.id));

                if (refusal) {
                    held.set(entry.id, refusal);
                }
            }
        });

        return held.size > 0 ? held : NO_HOLDS;
    }, [section, rule, assetHolds, groupPicks, shownAssets, selectedIds, refusalOf, multiple, choices, placeOf]);

    // Why picks can't be chosen now, by their keys, which holds Choose back until they can, or are
    // taken out: past the limit, still being processed, failed, refused by their library or the app's
    // rule beside those before them, or their form not ready.
    const choiceHolds = useMemo(() => {
        const held = new Map<string, AssetHold>();

        choices.forEach((choice, index) => {
            const hold: AssetHold | undefined =
                index >= limit
                    ? { status: "refused", text: text.mediaOverLimit(formatNumber(limit)) }
                    : (holdOf(choice.asset, choice.section, { text, formatPercent }) ??
                      refusalOf(choice.asset, choice.section, choices.slice(0, index), choice.trail) ??
                      unfilledOf(choice, index, choices));

            if (hold) {
                held.set(choiceKey(choice), hold);
            }
        });

        return held.size > 0 ? held : NO_HOLDS;
    }, [choices, limit, text, formatNumber, formatPercent, refusalOf, unfilledOf]);

    const holdOfChoice = useCallback((choice: MediaChoice) => choiceHolds.get(choiceKey(choice)), [choiceHolds]);

    const chooseHeld = useMemo(() => chooseHeldBy([...choiceHolds.values()], text), [choiceHolds, text]);

    // Whether a pick kept is of the same asset as a choice.
    const samePick = useCallback(
        (pick: Pick, { section, asset }: MediaChoice) => {
            const pickedIn = sectionsById.get(pick.sectionId);

            return pick.asset.id === asset.id && !!pickedIn && adapterOf(pickedIn) === adapterOf(section);
        },
        [sectionsById, adapterOf],
    );

    // The asset or group shown in the library's place, as it's listed now while it is: where it is among
    // what's shown, and among the assets, which Previous and Next go through.
    const viewed = useMemo(() => {
        if (!viewing || viewing.sectionId !== sectionId || !section) {
            return undefined;
        }

        const entry =
            leveled.find(({ id }) => id === viewing.entry.id) ??
            shownEntries.find(({ id }) => id === viewing.entry.id) ??
            viewing.entry;

        return {
            entry,
            index: shownEntries.findIndex(({ id }) => id === entry.id),
            step: shownAssets.findIndex(({ id }) => id === entry.id),
        };
    }, [viewing, sectionId, section, leveled, shownEntries, shownAssets]);

    // Where it is, which a search may have found it below what's open: what it's picked among, moved
    // from and listed in. There, what's open says nothing of what can be done to it, and it's asked of
    // the group it's in as far as that's known, and then the backend.
    const viewedTrail = viewing?.among ?? trail;
    const viewedFolderId = viewedTrail.at(-1)?.id ?? section?.rootId ?? "";
    const viewedElsewhere = viewedFolderId !== folderId;
    // On its way elsewhere, as a pick's "Show in library" may open it, or in a group that is, nothing is
    // done to it until it's there.
    const viewedMoving =
        !!viewing && (movingIds.has(viewing.entry.id) || viewedTrail.some(({ id }) => movingIds.has(id)));
    const viewedChangeable =
        !!section &&
        !section.readOnly &&
        !viewedMoving &&
        (viewedElsewhere ? allows("write", viewedTrail.at(-1)?.permissions) : writable);

    // The picks with the open library's share made `ids`: those of other libraries stay when several
    // can be chosen, in their place, and those `ids` adds go at the end, in the order shown, as many
    // as the limit and the app's rule let in.
    const picksWith = useCallback(
        (ids: ReadonlySet<string>, anchor: string | null): Picks => {
            if (sectionId === undefined || !section) {
                return NO_PICKS;
            }

            const kept = choices.filter((choice) => (inOpen(choice) ? ids.has(choice.asset.id) : multiple));
            const { fit, cut } = fitting(
                shownEntries.filter((entry) => ids.has(entry.id) && !selectedIds.has(entry.id)),
                section,
                kept,
            );

            if (cut) {
                sayFull();
            }

            return {
                items: [
                    ...kept.map(pickOf),
                    ...fit.map((asset) => ({ sectionId, asset, values: NO_VALUES, trail: placeOf(asset.id) })),
                ],
                anchor: anchor === null ? null : { sectionId, id: anchor },
            };
        },
        [sectionId, section, choices, inOpen, multiple, shownEntries, selectedIds, fitting, sayFull, placeOf],
    );

    // The open library's share as `ids` would make it, without the groups that can't be selected and
    // those it adds that can't be chosen now, as a Shift-click's range or Select all may hold.
    const selectable = useCallback(
        (ids: ReadonlySet<string>) =>
            new Set(
                [...ids].filter((id) =>
                    shownGroupIds.has(id) ? groupPicks.checks.has(id) : selectedIds.has(id) || !holds.has(id),
                ),
            ),
        [shownGroupIds, groupPicks, holds, selectedIds],
    );

    // What's selected while browsing made `ids`, the open library's alone, as it's acted on there: those
    // shown, in the order shown, after those selected already that a search leaves out, kept as they were.
    const browsePicks = useCallback(
        (ids: ReadonlySet<string>, anchor: string | null): Picks => {
            if (sectionId === undefined) {
                return NO_PICKS;
            }

            const shown = new Set(order);

            return {
                items: [
                    ...picks.items.filter(
                        (item) => item.sectionId === sectionId && ids.has(item.asset.id) && !shown.has(item.asset.id),
                    ),
                    ...shownEntries
                        .filter(({ id }) => ids.has(id))
                        .map((asset) => ({ sectionId, asset, values: NO_VALUES, trail: placeOf(asset.id) })),
                ],
                anchor: anchor === null ? null : { sectionId, id: anchor },
            };
        },
        [sectionId, order, picks.items, shownEntries, placeOf],
    );

    // Several at once, a click adds or takes away the asset, as a media picker does, and Shift adds
    // those from the last one clicked; what's selected in other libraries stays. One at a time, it
    // selects the asset alone, in place of what was selected in any library. Browsing, it's a file
    // manager's selection: one alone, Ctrl or ⌘ adding or taking out, Shift a range, groups among them,
    // and what can't be chosen now as well, as it's acted on rather than chosen.
    const press = useCallback(
        (index: number, keys: { toggle: boolean; range: boolean }) => {
            const id = order[index];

            if (id === undefined) {
                return;
            }

            if (browsing) {
                const base: EntrySelection = {
                    ids: selectedIds,
                    anchor: picks.anchor?.sectionId === sectionId ? picks.anchor.id : null,
                };
                const next = nextSelection(base, id, keys, order);

                setPicks(browsePicks(next.ids, next.anchor));

                return;
            }

            // One that can't be chosen now isn't selected; one selected already can be taken out.
            if (holds.has(id) && !selectedIds.has(id)) {
                return;
            }

            // A group is only selected by its check, though a range may run through one without.
            if (shownGroupIds.has(id) && !groupPicks.checks.has(id) && !(multiple && keys.range)) {
                return;
            }

            // With no room for it, nothing changes, and it's said, as its tile says nothing.
            if (full && !selectedIds.has(id) && !keys.range) {
                sayFull();

                return;
            }

            const base: EntrySelection = {
                ids: selectedIds,
                anchor: picks.anchor?.sectionId === sectionId ? picks.anchor.id : null,
            };
            // A group's check takes it out again, one at a time too, as nothing else on it could.
            const next =
                multiple || (shownGroupIds.has(id) && selectedIds.has(id))
                    ? nextSelection(base, id, { toggle: true, range: multiple && keys.range }, order)
                    : nextSelection(base, id, NO_MODIFIERS, order);

            setPicks(picksWith(selectable(next.ids), next.anchor));
        },
        [
            order,
            browsing,
            browsePicks,
            holds,
            shownGroupIds,
            groupPicks,
            selectedIds,
            full,
            sayFull,
            picks.anchor,
            sectionId,
            multiple,
            picksWith,
            selectable,
        ],
    );

    const selectAll = useCallback(() => {
        const all = new Set([...selectedIds, ...order]);

        setPicks(browsing ? browsePicks(all, order[0] ?? null) : picksWith(selectable(all), order[0] ?? null));
    }, [browsing, browsePicks, picksWith, selectable, selectedIds, order]);

    const clearSelection = useCallback(() => setPicks(NO_PICKS), []);

    // Moves one in the order they're handed over in, from the selected column.
    const moveChoice = useCallback(
        (from: number, to: number) => {
            const items = choices.map(pickOf);
            const [moved] = items.splice(from, 1);

            if (moved) {
                items.splice(to, 0, moved);
                setPicks((previous) => ({ ...previous, items }));
            }
        },
        [choices],
    );

    const removeChoice = useCallback(
        (choice: MediaChoice) => {
            setPicks((previous) => ({ ...previous, items: previous.items.filter((item) => !samePick(item, choice)) }));
        },
        [samePick],
    );

    // What the app's form holds for one pick, kept with it.
    const setChoiceValues = useCallback(
        (choice: MediaChoice, next: SetStateAction<Record<string, unknown>>) => {
            setPicks((previous) => ({
                ...previous,
                items: previous.items.map((item) => {
                    if (!samePick(item, choice)) {
                        return item;
                    }

                    const held = item.values === NO_VALUES ? choice.values : item.values;

                    return { ...item, values: typeof next === "function" ? next(held) : next };
                }),
            }));
        },
        [samePick],
    );

    // The asset view's Select: adds the asset, or with one at a time puts it in place of what was
    // selected, or takes it out.
    const toggleViewed = useCallback(() => {
        if (!viewed || !section || (isGroup(viewed.entry) && !groupPicks.checks.has(viewed.entry.id))) {
            return;
        }

        const choice = { asset: viewed.entry, section, values: NO_VALUES };

        if (selectedIds.has(viewed.entry.id)) {
            removeChoice(choice);
        } else if (!holdOf(viewed.entry, section, { text, formatPercent }) && !refusedNow(viewed.entry, section, viewedTrail)) {
            const pick = { ...pickOf(choice), trail: viewedTrail };

            setPicks((previous) => ({
                items: multiple ? [...previous.items, pick] : [pick],
                anchor: { sectionId: section.id, id: viewed.entry.id },
            }));
        }
    }, [viewed, section, groupPicks, selectedIds, removeChoice, multiple, text, formatPercent, refusedNow, viewedTrail]);

    // Whether what's open can be deleted from: its adapter does, its library can be changed, and it can
    // be written to. A listing's own `delete` is about the folder, not what's in it.
    const deletes = !!section && !!sectionAdapter.delete && !section.readOnly && writable;
    // Whether a group has details: what the app defines, or the adapter's own.
    const hasDetails = !!section && (!!section.properties || !!properties || !!sectionAdapter.properties);
    // Whether what's open can be moved from: as for deleting, by its adapter's `move`.
    const moves = !!section && !!sectionAdapter.move && !section.readOnly && writable;
    // Whether a group may have a form to edit it by.
    const editsGroups = !!section?.groupForm && !!sectionAdapter.updateGroup && !section.readOnly && writable;
    // A group opens for those, or to be edited, moved or deleted, the one way there is to.
    const opensGroups = hasDetails || deletes || moves || editsGroups;
    // Whether a group of a library opens for its details where what's allowed at the level it's in isn't
    // known until it's there, as from inside it, or from outside the media manager: what the app defines,
    // or anything to do to it.
    const groupOpensIn = useCallback(
        (target: MediaSection) => {
            const served = adapterOf(target);

            return (
                !!target.properties ||
                !!properties ||
                !!served.properties ||
                (!target.readOnly && (!!served.delete || !!served.move || (!!target.groupForm && !!served.updateGroup)))
            );
        },
        [adapterOf, properties],
    );
    const opensOpenGroup = !!section && groupOpensIn(section);

    // Opens an asset, or a group's details, in the library's place, where it is.
    const viewAt = useCallback(
        (entry: FileEntry) => {
            if (section) {
                setViewing({ sectionId: section.id, entry, among: placeOf(entry.id) });
            }
        },
        [section, placeOf, setViewing],
    );

    const openAsset = useCallback(
        (index: number) => {
            const entry = shownEntries[index];

            if (entry && (!isGroup(entry) || opensGroups)) {
                viewAt(entry);
            }
        },
        [shownEntries, opensGroups, viewAt],
    );

    // Goes to a level of a library, with what was over the library gone, as opening a folder ends a
    // search in the file manager, and says where it is, as the focus only says what it's on. Browsing,
    // what was selected goes, as it was for acting on where it was, as a file manager's does.
    const leaveFor = useCallback(
        (target: MediaSection, next: readonly FileEntry[]) => {
            goTo({ sectionId: target.id, trail: next });
            stopSearching();
            setViewing(null);
            setUploadStep(null);
            setProcessStep(null);
            setMoveStep(null);
            setEditStep(null);
            setFieldsEdit(null);
            setCreatingAt(null);

            if (browsing) {
                setPicks(NO_PICKS);
            }

            announce(text.mediaInGroup(isolate(next.at(-1)?.name ?? target.label)));
        },
        [goTo, stopSearching, setViewing, browsing, setPicks, announce, text],
    );

    // Another level of the open library, the group left or the first thing in it taking the focus.
    const showLevel = useCallback(
        (next: readonly FileEntry[], groupId: string | null) => {
            if (!section) {
                return;
            }

            levelFocusRef.current = {
                key: `${section.id}/${next.at(-1)?.id ?? section.rootId}`,
                groupId,
                waited: false,
            };
            leaveFor(section, next);
        },
        [section, leaveFor],
    );

    // Into a group, from wherever it's shown, as a search may have found it far below what's open.
    const enterGroup = useCallback(
        (group: FileEntry) => showLevel([...placeOf(group.id), group], null),
        [showLevel, placeOf],
    );

    // Back to a level on the way here, the group left through it taking the focus.
    const goToLevel = useCallback(
        (depth: number) => showLevel(trail.slice(0, depth), trail[depth]?.id ?? null),
        [showLevel, trail],
    );

    // A click on a group in the grid, and Alt+Up there.
    const enterGroupAt = useCallback(
        (index: number) => {
            const group = shownEntries[index];

            if (group) {
                enterGroup(group);
            }
        },
        [shownEntries, enterGroup],
    );

    const levelUp = useCallback(() => goToLevel(trail.length - 1), [goToLevel, trail.length]);

    // The focus goes in and comes back with the user, once what it goes to is listed: the group left,
    // or the first thing in the level; or with nothing to take it, the way back, or the search. If
    // that took a moment and the focus went elsewhere meanwhile, it stays there.
    useLayoutEffect(() => {
        const asked = levelFocusRef.current;

        // Not before the level asked for shows, which an app keeping the location may pass back later.
        if (!asked || asked.key !== levelKey) {
            return;
        }

        const index = asked.groupId === null ? 0 : shownEntries.findIndex(({ id }) => id === asked.groupId);
        const found = index !== -1 && index < shownEntries.length;

        if (!found && state?.status !== "ready" && state?.status !== "error") {
            asked.waited = true;

            return;
        }

        levelFocusRef.current = null;

        if (asked.waited && !focusLost()) {
            return;
        }

        if (!found || !gridRef.current?.focusAt(index)) {
            (groupDetailsRef.current ?? searchButtonRef.current)?.focus();
        }
        // A finished move's Show may ask for the level already open, when only its notice goes, and a drag
        // resting on the open library's row for the root a search is open at, when only the search does.
    }, [shownEntries, state?.status, levelKey, moveNotice, searching]);

    // A group just made, with no details to open, takes the focus from the button once it's listed.
    useLayoutEffect(() => {
        const id = createdRef.current;
        const index = id === null ? -1 : shownEntries.findIndex((entry) => entry.id === id);

        if (index === -1) {
            return;
        }

        createdRef.current = null;

        if (focusLost() || document.activeElement === newGroupRef.current) {
            gridRef.current?.focusAt(index);
        }
    }, [shownEntries]);

    // The details of the group open, shown from the level it's in, as it's that level it's moved from,
    // deleted from and listed in. The view takes the focus, so no tile is asked to.
    const openGroupDetails = useCallback(() => {
        if (!section || !openGroup) {
            return;
        }

        const parent = trail.slice(0, -1);

        goTo({ sectionId: section.id, trail: parent });
        stopSearching();
        setCreatingAt(null);

        if (browsing) {
            setPicks(NO_PICKS);
        }

        setViewing({ sectionId: section.id, entry: openGroup, fromInside: true, among: parent });
    }, [section, openGroup, trail, goTo, stopSearching, browsing, setPicks, setViewing]);

    // Back to the library, the asset's tile taking the focus when the view had it; or back into the
    // group its details were opened from, as it was left.
    const closeAsset = useCallback(() => {
        const view = panelRef.current?.querySelector("section");
        const hadFocus = view?.contains(document.activeElement) || focusLost();

        if (viewing?.fromInside) {
            showLevel([...trail, viewed?.entry ?? viewing.entry], null);
            levelFocusRef.current = null;
            backInsideRef.current = hadFocus;

            return;
        }

        backFromRef.current = hadFocus ? (viewing?.entry.id ?? null) : null;
        setViewing(null);
    }, [viewing, viewed, trail, showLevel, setViewing]);

    useLayoutEffect(() => {
        if (backInsideRef.current && groupDetailsRef.current) {
            backInsideRef.current = false;
            groupDetailsRef.current.focus();
        }
    }, [viewed, trail]);

    useLayoutEffect(() => {
        const id = backFromRef.current;
        const deletedAt = deletedAtRef.current;

        backFromRef.current = null;
        deletedAtRef.current = null;

        if (viewed || (id === null && deletedAt === null)) {
            return;
        }

        // The asset deleted leaves its place to the next one, or the last when it was the last.
        const index =
            deletedAt !== null
                ? Math.min(Math.max(deletedAt, 0), shownEntries.length - 1)
                : shownEntries.findIndex((entry) => entry.id === id);
        // With no tile to go to, as the last one in it was deleted, the way back, or the search.
        if (!gridRef.current?.focusAt(index)) {
            (groupDetailsRef.current ?? searchButtonRef.current)?.focus();
        }
    }, [viewed, shownEntries]);

    // A double click or Enter: chooses the asset, with the rest selected when several can be. Without
    // `onChoose` there's no choosing to finish, so it opens it in the library's place, selecting it
    // alone only when browsing, as what the app is taking picks for isn't to be replaced by opening one.
    const activate = useCallback(
        (index: number) => {
            const entry = shownEntries[index];

            if (!entry || !section) {
                return;
            }

            if (isGroup(entry)) {
                enterGroup(entry);

                return;
            }

            if (!onChoose) {
                if (!choosing) {
                    setPicks({
                        items: [{ sectionId: section.id, asset: entry, values: NO_VALUES, trail: placeOf(entry.id) }],
                        anchor: { sectionId: section.id, id: entry.id },
                    });
                }

                openAsset(index);

                return;
            }

            // One that can't be chosen now opens instead, to see how it stands.
            if (holds.has(entry.id)) {
                openAsset(index);

                return;
            }

            const picked = choices.find((choice) => inOpen(choice) && choice.asset.id === entry.id);

            // With no room for it, it opens too, as there's nothing to add it to.
            if (!picked && full) {
                openAsset(index);

                return;
            }

            const chosen = picked ?? { asset: entry, section, values: defaultsOf(entry, section) };
            const handed = multiple ? [...choices.filter((choice) => choice !== chosen), chosen] : [chosen];

            // Its form asks for more first: it's selected instead, its row saying what.
            if (!picked && unfilledOf(chosen, handed.length - 1, handed)) {
                press(index, { toggle: false, range: false });

                return;
            }

            // The others selected hold it back as they hold Choose.
            if (!handed.some((choice) => choiceHolds.has(choiceKey(choice)))) {
                handOver(handed);
            }
        },
        [
            shownEntries,
            onChoose,
            choosing,
            handOver,
            multiple,
            choices,
            inOpen,
            section,
            openAsset,
            holds,
            choiceHolds,
            defaultsOf,
            unfilledOf,
            press,
            full,
            enterGroup,
            placeOf,
        ],
    );

    const closeLibraries = useCallback(() => {
        setLibrariesOpen(false);
        librariesOpenerRef.current?.focus();
    }, []);

    // A library, at the group it was left at, said as a level is, as the list of libraries keeps the
    // focus or gives it back to the button opening it. Opening it from the drawer closes it.
    const openSection = useCallback(
        (id: string) => {
            const target = sectionsById.get(id);

            if (target) {
                leaveFor(target, rememberedTrail(target));
            }

            if (librariesOpen) {
                closeLibraries();
            }
        },
        [sectionsById, leaveFor, rememberedTrail, librariesOpen, closeLibraries],
    );

    // An asset shown in its library's place among the groups it's in, with what was over the library
    // gone and the overlay closing so it shows.
    const showAt = useCallback(
        (target: MediaSection, entry: FileEntry, among: readonly FileEntry[]) => {
            goTo({ sectionId: target.id, trail: among });
            stopSearching();
            setViewing({ sectionId: target.id, entry, among });
            setUploadStep(null);
            setProcessStep(null);
            setMoveStep(null);
            setEditStep(null);
            setCreatingAt(null);
            setChosenOverlay(false);
        },
        [goTo, stopSearching, setViewing, setChosenOverlay],
    );

    // A pick's "Show in library": its library, open at it, the overlay closing so it shows.
    const showInLibrary = useCallback((choice: MediaChoice) => {
        const pickedAmong = choice.trail;

        // A group is shown by going in, as it may have no details, and what's in it is what it's picked for.
        if (isGroup(choice.asset)) {
            const next = [...(pickedAmong ?? NO_TRAIL), choice.asset];

            levelFocusRef.current = { key: `${choice.section.id}/${choice.asset.id}`, groupId: null, waited: false };
            leaveFor(choice.section, next);
            setChosenOverlay(false);

            return;
        }

        // Among the groups it was picked in, so back from it goes to its fellows, or else where its
        // library was left.
        showAt(choice.section, choice.asset, pickedAmong ?? rememberedTrail(choice.section));
    }, [leaveFor, rememberedTrail, setChosenOverlay, showAt]);

    // A location the app changed of itself, as when its URL goes back: what was over the library goes, as
    // when the user goes to a level, but for what the app changed along with it, and where it is now is
    // said, the focus staying where it is. One the media manager asked for has seen to all that itself.
    const seenLocation = useRef(location);
    const lastViewed = useRef(viewedValue);
    const lastSearch = useRef(searchValue);

    useLayoutEffect(() => {
        const before = seenLocation.current;

        seenLocation.current = location;

        if (sameLocation(before, location)) {
            return;
        }

        if (askedLocation.current && sameLocation(askedLocation.current, location)) {
            askedLocation.current = null;

            return;
        }

        if (viewedValue === lastViewed.current) {
            setViewing(null);
        }

        if (searchValue === lastSearch.current) {
            stopSearching();
        }

        setUploadStep(null);
        setProcessStep(null);
        setMoveStep(null);
        setEditStep(null);
        setCreatingAt(null);

        if (browsing) {
            setPicks(NO_PICKS);
        }

        announce(text.mediaInGroup(isolate(levelName)));
    }, [location, viewedValue, searchValue, setViewing, stopSearching, browsing, setPicks, announce, text, levelName]);

    // What was shown and searched as of the last render, to tell what the app changed with the location.
    useLayoutEffect(() => {
        lastViewed.current = viewedValue;
        lastSearch.current = searchValue;
    });

    // What the library is listed again by, a search through it being asked again too.
    const reloadLibrary = useCallback(() => {
        setChanges((count) => count + 1);
        reload();
    }, [reload]);

    // Down or Enter in the field goes on to the assets shown, staying in the field with none.
    const focusAssets = () => {
        panelRef.current?.querySelector<HTMLElement>('[role="listbox"] [role="option"][tabindex="0"]')?.focus();
    };

    // Sends files into a level of a library, each its own upload, kept both with what's there of its
    // name, with what its upload form held, and folders, each made a group there with everything in it,
    // by the library's rules for groups, its files kept both with what's there and sent with the same.
    const sendUpload = useCallback(
        (
            target: MediaSection,
            into: UploadStep["into"],
            holder: FileEntry | null,
            files: File[],
            values: Readonly<Record<string, unknown>> | undefined,
            groups: FolderUpload[] = [],
        ) => {
            const served = adapterOf(target);
            const patterns = uploadPatterns(target);
            const ids = [
                ...uploads.queue.add(served, into, files, "keepBoth", values),
                ...uploads.queue.addFolders(served, into, groups, "keepBoth", {
                    accepts: (file) => acceptsFile(patterns, file),
                    values,
                    makeFolder: groupMaker(target, served, text.mediaGroupRefusedIn),
                    folderEntry: holder ?? undefined,
                }),
            ];
            // Files only go into the level open, a step covering it while it asks first.
            const level: UploadLevel = { sectionId: target.id, folderId: into.id, trail };

            setUploadLevels((previous) => new Map([...previous, ...ids.map((id): [number, UploadLevel] => [id, level])]));
        },
        [uploads.queue, adapterOf, trail, text],
    );

    // What was picked, dropped or pasted into the open level: checked first, and sent at once when
    // there's nothing to ask or say; otherwise the upload step shows in the library's place.
    const askUpload = useCallback(
        (dropped: DroppedFiles) => {
            if (!section || !takesFiles || dropped.files.length + dropped.folders.length === 0) {
                return;
            }

            const into = { id: folderId, name: levelName };
            const holder = openGroup ?? null;
            const check = checkMediaUpload(
                section,
                sectionAdapter,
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
                sendUpload(section, into, holder, check.files, undefined);

                return;
            }

            setViewing(null);
            uploadStepCount.current += 1;
            setUploadStep({ key: uploadStepCount.current, sectionId: section.id, into, holder, check, form });
        },
        [
            section,
            takesFiles,
            takesFolders,
            sectionAdapter,
            folderId,
            levelName,
            openGroup,
            state?.entries,
            newGroupForm,
            text,
            sendUpload,
            setViewing,
        ],
    );

    // Opens the browser's folder picker, which only opens from a click or a key press. It hands over the
    // files below the folder picked, each with its path in it, which the browser may ask about first.
    const pickFolder = useCallback(() => {
        const picker = folderPickerRef.current;

        if (picker) {
            picker.webkitdirectory = true;
            picker.click();
        }
    }, []);

    // Puts a file in an asset's place, an upload of its own, with what its library's upload form held.
    // One still being put in that asset's place is called off, as the file picked last is the one wanted.
    const sendReplace = useCallback(
        (target: Replacing, file: File, values: Readonly<Record<string, unknown>> | undefined) => {
            const library = sectionsById.get(target.sectionId);

            if (!library) {
                return;
            }

            const served = adapterOf(library);
            const folder = levelOfReplaced(target, library);

            uploads.queue.getItems().forEach((item) => {
                if (
                    item.kind === "file" &&
                    item.adapter === served &&
                    item.replaces?.id === target.entry.id &&
                    (item.status === "queued" || item.status === "uploading")
                ) {
                    uploads.queue.cancel(item.id);
                }
            });

            const id = uploads.queue.replace(served, folder, target.entry, file, values);
            const level: UploadLevel = { sectionId: library.id, folderId: folder.id, trail: target.among };

            setUploadLevels((previous) => new Map([...previous, [id, level]]));
        },
        [sectionsById, adapterOf, uploads.queue],
    );

    // A file picked to take the place of the asset shown: checked first, and sent at once when there's
    // nothing to ask or say; otherwise the step shows over the asset's view, as the upload step does
    // over the library.
    const askReplace = useCallback(
        (file: File) => {
            const target = replaceTarget.current;
            const library = target && sectionsById.get(target.sectionId);

            if (!target || !library) {
                return;
            }

            const check = checkReplacement(library, file);
            const form = check.files.length > 0 ? (library.uploadForm?.(check.files, target.entry) ?? null) : null;

            if (check.files.length > 0 && !form) {
                sendReplace(target, file, undefined);

                return;
            }

            uploadStepCount.current += 1;
            setUploadStep({
                key: uploadStepCount.current,
                sectionId: library.id,
                into: levelOfReplaced(target, library),
                holder: target.among.at(-1) ?? null,
                check,
                form,
                replaces: target,
            });
        },
        [sectionsById, sendReplace],
    );

    // Sends a file into a part of an asset, an upload of its own, with what the part's form held.
    const sendPart = useCallback(
        (target: PartTarget, file: File, values: Readonly<Record<string, unknown>> | undefined) => {
            const library = sectionsById.get(target.sectionId);

            if (!library) {
                return;
            }

            const served = adapterOf(library);
            const folder = levelOfReplaced(target, library);
            const id = uploads.queue.uploadPart(
                served,
                folder,
                { entry: target.entry, part: target.part, label: target.label },
                file,
                values,
            );
            const level: UploadLevel = { sectionId: library.id, folderId: folder.id, trail: target.among };

            setUploadLevels((previous) => new Map([...previous, [id, level]]));
        },
        [sectionsById, adapterOf, uploads.queue],
    );

    // Files picked to go into a part of the asset shown: checked against the types the part takes, and
    // sent at once when there's nothing to ask or say; otherwise the step shows over the asset's view, as
    // a file taking its place does, with the part's own form.
    const askPart = useCallback(
        (files: File[]) => {
            const target = partTarget.current;
            const library = target && sectionsById.get(target.sectionId);

            if (!target || !library || files.length === 0) {
                return;
            }

            const check = checkPartUpload(target.upload.accept, files);
            const form = check.files.length > 0 ? (target.upload.form?.(check.files, target.entry) ?? null) : null;

            if (check.refused.length === 0 && !form) {
                check.files.forEach((file) => sendPart(target, file, undefined));

                return;
            }

            uploadStepCount.current += 1;
            setUploadStep({
                key: uploadStepCount.current,
                sectionId: library.id,
                into: levelOfReplaced(target, library),
                holder: target.among.at(-1) ?? null,
                check,
                form,
                part: target,
            });
        },
        [sectionsById, sendPart],
    );

    // Leaves the upload step, the focus going to Upload when the step had it.
    const closeUploadStep = useCallback(() => {
        const step = panelRef.current?.querySelector("section");

        if (step?.contains(document.activeElement) || focusLost()) {
            uploadButtonRef.current?.focus();
        }

        setUploadStep(null);
    }, []);

    // A file picked to take an asset's place, or files to go into a part of it, are asked about over that
    // asset's view, while it's shown.
    const stepOver = uploadStep?.replaces ?? uploadStep?.part;
    const shownStep =
        uploadStep && uploadStep.sectionId === sectionId && (!stepOver || stepOver.entry.id === viewed?.entry.id)
            ? uploadStep
            : null;
    // The move step, over the asset shown, or over the library for what's selected at the level open.
    const shownMove =
        moveStep &&
        moveStep.sectionId === sectionId &&
        (moveStep.levelKey === undefined
            ? moveStep.entries[0]?.id === viewed?.entry.id
            : moveStep.levelKey === levelKey && !viewed)
            ? moveStep
            : null;
    // Edit fields, over the library for what's selected at the level open while browsing; anything
    // else showing there drops it, so it never comes back later about what was selected then.
    const shownFieldsEdit =
        browsing && fieldsEdit?.sectionId === sectionId && fieldsEdit.levelKey === levelKey && !viewed
            ? fieldsEdit
            : null;

    if (fieldsEdit && !shownFieldsEdit) {
        setFieldsEdit(null);
    }

    // A step for what's selected, moving it or changing its fields, over the library, which covers what
    // the library's header and grid offer as another step does.
    const selectionStep = (!!shownMove && shownMove.levelKey !== undefined) || !!shownFieldsEdit;
    // Nothing to search while an asset or a step is shown in the library's place; a search under way
    // comes back with the library.
    const searchable = !!section && !viewed && !shownStep && !formingGroup && !selectionStep;

    // How many the search found once it's answered, said for each new query, as nothing else says it.
    const matchCount =
        searching && searchable && (search.on ? search.status === "ready" : state?.status === "ready")
            ? shownEntries.length
            : null;

    useMatchCount(query, matchCount, announce, text.searchResultCount, levelFilters.key);

    // Files dragged over the library are taken there while it's shown and takes them, of the types
    // it takes as far as a drag tells; otherwise the frame refuses them.
    const dropsFiles = takesFiles && !viewed && !shownStep && !formingGroup && !selectionStep;
    const patterns = useMemo(() => (section ? uploadPatterns(section) : null), [section]);

    const { dropping, offerDrop, leaveDrop, takeDrop, pasteFiles } = useFilesDrop(dropsFiles, patterns, askUpload);

    // Each upload done, by its entry's id, waits to be listed in its library. One the backend had
    // already, or put in another group, is said, with where it is, which the panel's row keeps.
    useEffect(() => {
        const placed = new Map<number, UploadPlace>();

        uploads.items.forEach((item) => {
            const { id, status, entryId } = item;
            const level = uploadLevels.get(id);

            // A file put in an asset's place, or into a part of it, arrives nowhere, the asset being where
            // it was, and a folder made a group shows as its listing has it, never selected, its files
            // being in it.
            if (
                status !== "done" ||
                arrivedRef.current.has(id) ||
                (item.kind === "file" && (item.replaces || item.partOf)) ||
                item.kind === "folder"
            ) {
                return;
            }

            arrivedRef.current.add(id);

            if (level === undefined || entryId === undefined) {
                return;
            }

            const library = sectionsById.get(level.sectionId);
            const place =
                library && item.kind === "file"
                    ? uploadPlaceOf(item, library.rootId, level.folderId, level.trail)
                    : undefined;
            const key = (arrivalCount.current += 1);

            if (library && place && item.kind === "file") {
                const said = place.existing ? text.mediaUploadExisting : text.mediaUploadElsewhere;

                placed.set(id, place);
                announce(said(isolate(item.file.name), isolate(uploadPlaceName(place.among, library))));
            }

            setArrivals((previous) => [
                ...previous,
                { key, uploadId: id, sectionId: level.sectionId, entryId, placed: place?.elsewhere ? place : undefined },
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
    }, [uploads.items, uploadLevels, sectionsById, announce, text]);

    // A file put in an asset's place: what was said of the asset's processing no longer stands, as it
    // may have failed, nor what's kept of its details, and every library on its adapter is listed again,
    // so what's made of the new file is followed from its listing, and its picture, its view and its
    // picks follow it. Said, as the focus stays where it was.
    useEffect(() => {
        uploads.items.forEach((item) => {
            if (item.kind !== "file" || !item.replaces || item.status !== "done" || arrivedRef.current.has(item.id)) {
                return;
            }

            arrivedRef.current.add(item.id);
            forgetStates(item.adapter, [item.replaces.id]);
            propertiesCache.forgetDetails(item.replaces, item.adapter);
            relistAll(item.adapter, [item.folder.id]);
            announce(text.mediaReplaceDone(isolate(item.replaces.name)));
        });
    }, [uploads.items, forgetStates, propertiesCache, relistAll, announce, text]);

    // A file uploaded into a part of an asset: the asset's properties are asked for again, by its id, as
    // its listing may say nothing new, what came before showing meanwhile, so the part shows it, and
    // every library on its adapter is listed again, so what its backend makes of it is followed from
    // the listing. Said, as the focus stays where it was.
    useEffect(() => {
        uploads.items.forEach((item) => {
            if (item.kind !== "file" || !item.partOf || item.status !== "done" || arrivedRef.current.has(item.id)) {
                return;
            }

            const { entry, label } = item.partOf;

            arrivedRef.current.add(item.id);
            forgetStates(item.adapter, [entry.id]);
            propertiesCache.renewDetails(entry, item.adapter);
            relistAll(item.adapter, [item.folder.id]);
            announce(text.mediaPartUploaded(isolate(item.file.name), label, isolate(entry.name)));
        });
    }, [uploads.items, forgetStates, propertiesCache, relistAll, announce, text]);

    // Once the open library lists what arrived, its tile takes the place of the upload's, and while
    // the app takes a choice, it's selected, as a media picker does: added to what's selected, or
    // one at a time, the last to arrive in place of it. One still being processed is selected too,
    // holding Choose back until it's done, as it was uploaded to be chosen; one whose processing
    // failed, or its library or the app's rule refuses, isn't, nor any there's no room for, which only
    // show.
    useEffect(() => {
        if (!section) {
            return;
        }

        const listedById = state?.status === "ready" ? new Map(library.map((entry) => [entry.id, entry])) : undefined;
        const here = arrivals.filter(
            (waiting) => waiting.sectionId === section.id && (waiting.placed || listedById?.has(waiting.entryId)),
        );

        if (here.length === 0) {
            return;
        }

        const keys = new Set(here.map((waiting) => waiting.key));
        // Each with the groups it's in: the level open, or where the backend had it, or put it.
        const amongOf = new Map<string, readonly FileEntry[]>();
        const assets = here
            .flatMap((waiting) => {
                const asset = waiting.placed?.entry ?? listedById?.get(waiting.entryId);

                if (asset) {
                    amongOf.set(asset.id, waiting.placed?.among ?? trail);
                }

                return asset ?? [];
            })
            .filter(({ processing }) => processing?.status !== "failed" || processing.usable)
            .filter((asset) => (section.selectable?.(asset) ?? true) === true);
        const among = (asset: FileEntry) => amongOf.get(asset.id) ?? trail;
        const last = (
            multiple ? assets : assets.filter((asset) => !refusalOf(asset, section, NO_CHOICES, among(asset)))
        ).at(-1);

        setArrivals((previous) => previous.filter((waiting) => !keys.has(waiting.key)));

        if (!choosing || !last) {
            return;
        }

        const { fit, cut } = multiple
            ? fitting(
                  assets.filter((asset) => !choices.some((choice) => inOpen(choice) && choice.asset.id === asset.id)),
                  section,
                  choices,
                  amongOf,
              )
            : { fit: assets, cut: false };

        if (cut) {
            sayFull();
        }

        setPicks((previous) => {
            if (!multiple) {
                return {
                    items: [{ sectionId: section.id, asset: last, values: NO_VALUES, trail: among(last) }],
                    anchor: { sectionId: section.id, id: last.id },
                };
            }

            const added = fit.filter(
                (asset) => !previous.items.some((item) => samePick(item, { asset, section, values: NO_VALUES })),
            );

            return added.length === 0
                ? previous
                : {
                      ...previous,
                      items: [
                          ...previous.items,
                          ...added.map((asset) => ({ sectionId: section.id, asset, values: NO_VALUES, trail: among(asset) })),
                      ],
                  };
        });
    }, [
        section,
        state?.status,
        library,
        arrivals,
        choosing,
        multiple,
        samePick,
        refusalOf,
        fitting,
        choices,
        inOpen,
        sayFull,
        trail,
    ]);

    // The open level's uploads, before what it holds: those waiting or being sent, and those done until
    // they're listed. Each shows only where it's going. A folder shows until the group made of it is
    // listed, whose tile then says how far its upload has got.
    const shownUploads = useMemo(() => {
        if (sectionId === undefined) {
            return NO_UPLOADS;
        }

        // Not what the backend has in another group, which isn't waited for here.
        const waiting = new Set(arrivals.flatMap((arrival) => (arrival.placed ? [] : arrival.uploadId)));
        const listedIds = new Set(level.map(({ id }) => id));
        const shown = uploads.items.filter((item) => {
            const uploaded = uploadLevels.get(item.id);
            const active = item.status === "queued" || item.status === "uploading";
            const here = uploaded?.sectionId === sectionId && uploaded.folderId === folderId;

            return item.kind === "folder"
                ? here && active && !(item.entryId !== undefined && listedIds.has(item.entryId))
                : here && !item.replaces && !item.partOf && (active || waiting.has(item.id));
        });

        return shown.length > 0 ? shown : NO_UPLOADS;
    }, [sectionId, folderId, arrivals, uploads.items, uploadLevels, level]);

    // Forgets the ended uploads, and the levels they went into.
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
            const level = uploadLevels.get(item.id);
            const library = level && sectionsById.get(level.sectionId);

            return level?.placed && library ? uploadPlaceName(level.placed.among, library) : item.folder.name;
        },
        [uploadLevels, sectionsById],
    );

    // What the backend had already, or put in another group, opens where it is, as a pick's "Show in
    // library" does, and so does an asset whose file was replaced, or that a file went into a part of,
    // and a folder goes into the group made of it, while its library is there and served by the adapter
    // it went through.
    const canShowUpload = useCallback(
        (item: UploadItem) => {
            const level = uploadLevels.get(item.id);
            const shows =
                item.kind === "folder" ? !!item.entry : !!level?.placed || !!item.replaces || !!item.partOf;
            const library = level && !level.lost && shows && sectionsById.get(level.sectionId);

            return !!library && adapterOf(library) === item.adapter;
        },
        [uploadLevels, sectionsById, adapterOf],
    );

    const showUpload = useCallback(
        (item: UploadItem) => {
            const level = uploadLevels.get(item.id);
            const library = level && sectionsById.get(level.sectionId);

            if (item.kind === "folder") {
                if (level && library && item.entry && canShowUpload(item)) {
                    const next = [...level.trail, item.entry];

                    if (library.id === sectionId) {
                        showLevel(next, null);
                    } else {
                        leaveFor(library, next);
                    }
                }

                return;
            }

            const asset = item.replaces ?? item.partOf?.entry;
            const place = asset ? { entry: item.entry ?? asset, among: level?.trail ?? NO_TRAIL } : level?.placed;

            if (!level || !place || !library || !canShowUpload(item)) {
                return;
            }

            const { entry, among } = place;

            // Another level, so what was selected while browsing goes, as it was for acting where it was.
            if (browsing && !(library.id === sectionId && sameTrail(among, trail))) {
                setPicks(NO_PICKS);
            }

            showAt(library, entry, among);
        },
        [uploadLevels, sectionsById, canShowUpload, browsing, sectionId, trail, setPicks, showAt, showLevel, leaveFor],
    );

    // One pick's details: its own errors, then the app's form for it, drawn with what it holds, and
    // what can read and change the others.
    const renderDetails = useMemo(
        () =>
            asksPicks || choiceErrorKey
                ? (choice: MediaChoice, index: number) => {
                      const state = pickState(choice, index, choices);
                      const form = formOf(choice.asset, choice.section);

                      return (
                          <>
                              <ChoiceMessages
                                  messages={choiceMessages(choiceErrorKey, state.errors, state.index, choice.asset)}
                              />
                              {form && (
                                  <PickFormBody
                                      form={form}
                                      sectionId={choice.section.id}
                                      params={{
                                          ...state,
                                          setValues: (next) => setChoiceValues(choice, next),
                                          setChoiceValues,
                                      }}
                                  />
                              )}
                          </>
                      );
                  }
                : undefined,
        [asksPicks, formOf, choiceErrorKey, pickState, choices, setChoiceValues],
    );

    // How much of a pick there is to fix, for its row in the list, whose form isn't open: each field
    // its form has now with an error, and its own errors as one more.
    const problemsOf = useMemo(
        () =>
            (asksPicks || choiceErrorKey) && errors !== NO_ERRORS
                ? (choice: MediaChoice) => {
                      const place = errorPlaces.get(identityOf(choice));

                      if (place === undefined) {
                          return 0;
                      }

                      const own = choiceMessages(choiceErrorKey, errors, place, choice.asset).length > 0 ? 1 : 0;
                      const form = formOf(choice.asset, choice.section);

                      return (
                          own +
                          countErrorsAt(errors, form?.errorKeys?.(pickState(choice, place, choices)) ?? NO_ERROR_KEYS)
                      );
                  }
                : undefined,
        [asksPicks, formOf, choiceErrorKey, errors, errorPlaces, identityOf, pickState, choices],
    );

    // A library's own previewers first, as its backend delivers what it holds, then the media
    // manager's.
    // Only a library drawn by the app has its assets depend on the section's object, which an app may
    // make afresh each render, so the media manager's own tiles don't all draw again as it does.
    const sectionRenderAsset = section?.renderAsset ?? renderAsset;
    const drawAsset = useMemo<MediaAssetDraw | undefined>(
        () => (section && sectionRenderAsset ? (params) => sectionRenderAsset({ ...params, section }) : undefined),
        [section, sectionRenderAsset],
    );
    const sectionRenderGroup = section?.renderGroup ?? renderGroup;
    const drawGroup = useMemo<MediaAssetDraw | undefined>(
        () => (section && sectionRenderGroup ? (params) => sectionRenderGroup({ ...params, section }) : undefined),
        [section, sectionRenderGroup],
    );
    const drawHeader = section?.groupHeader ?? groupHeader;
    const [layouts, setLayouts] = useSetting<MediaLayouts>({
        name: "layout",
        component: "MediaManager",
        value: layoutProp,
        defaultValue: defaultLayout,
        onChange: onLayoutChange,
    });
    const offeredLayouts = section ? layoutsOf(section) : NO_SECTION_LAYOUTS;
    const chosenLayout = section ? layouts[section.id] : undefined;
    const layout = chosenLayout && offeredLayouts.includes(chosenLayout) ? chosenLayout : offeredLayouts[0];
    const otherLayout = offeredLayouts.find((each) => each !== layout);

    // What was at the top stays there in the other layout, as rows and tiles aren't the same height,
    // which the grid's lines see to (`useVirtualLines`).
    const switchLayout = () => {
        if (section && otherLayout) {
            setLayouts((current) => ({ ...current, [section.id]: otherLayout }));
        }
    };

    const sectionPreviewers = useMemo(
        () => (section?.previewers ? [...section.previewers, ...previewers] : previewers),
        [section?.previewers, previewers],
    );

    // What an entry of the open library shows: its library's own definitions, as its backend's data is
    // its own, or else the media manager's, by the entry; without either, the adapter's own groups.
    const definitionsOf = useCallback(
        (entry: FileEntry) => {
            if (!section) {
                return undefined;
            }

            const own = section.properties;

            return (typeof own === "function" ? own(entry) : own) ?? properties?.(entry, section);
        },
        [section, properties],
    );

    // What the asset or group shown shows.
    const viewedEntry = viewed?.entry;
    const viewedGroup = !!viewedEntry && isGroup(viewedEntry);
    const viewedDefinitions = useMemo(
        () => (viewedEntry ? definitionsOf(viewedEntry) : undefined),
        [viewedEntry, definitionsOf],
    );

    // Why the asset shown can't be chosen now, which its view shows, with Select held.
    const viewedHold = useMemo(
        () =>
            viewedEntry && section && (!viewedGroup || groupPicks.checks.has(viewedEntry.id))
                ? (holdOf(viewedEntry, section, { text, formatPercent }) ??
                  (selectedIds.has(viewedEntry.id) ? undefined : refusedNow(viewedEntry, section, viewedTrail)))
                : undefined,
        [viewedEntry, viewedGroup, groupPicks, section, text, formatPercent, selectedIds, refusedNow, viewedTrail],
    );

    // The backend's work on it while it can be chosen all the same, which its view shows, or its file
    // being replaced, or files being sent into its parts, which is what's under way.
    const viewedWork = useMemo(
        () =>
            viewedEntry
                ? (replacing.get(viewedEntry.id) ?? workOf(viewedEntry, { text, formatPercent }))
                : undefined,
        [viewedEntry, replacing, text, formatPercent],
    );

    // What can be asked of the asset shown: its library's process form for it, where its adapter
    // takes them and it can be changed.
    const viewedProcess = useMemo(
        () =>
            viewedEntry &&
            !viewedGroup &&
            section &&
            sectionAdapter.process &&
            !section.readOnly &&
            !viewedMoving &&
            allows("write", viewedElsewhere ? undefined : state?.permissions, viewedEntry.permissions)
                ? (section.processForm?.(viewedEntry) ?? null)
                : null,
        [viewedEntry, viewedGroup, section, sectionAdapter, viewedMoving, viewedElsewhere, state?.permissions],
    );

    // Whether the asset or group shown can be deleted: where what's open can be, and it allows it.
    const viewedDeletable =
        !!viewedEntry && !!sectionAdapter.delete && viewedChangeable && allows("delete", viewedEntry.permissions);

    // Whether the asset or group shown can be moved: where what's open can be, it allows it, and there's
    // somewhere for it to go, a level above or another group here, or another library taking it, so a
    // flat library alone of its kind offers nothing.
    const viewedGoesHere =
        viewedTrail.length > 0 || leveled.some((entry) => isGroup(entry) && entry.id !== viewedEntry?.id);
    const viewedMovable =
        !!viewedEntry &&
        !!section &&
        !!sectionAdapter.move &&
        viewedChangeable &&
        allows("move", viewedEntry.permissions) &&
        (viewedGoesHere || librariesTaking(groups, section, [viewedEntry], adapter).length > 0);

    // Whether the asset shown can have its file replaced: its adapter replaces files, and its library
    // takes files and can be changed where it is, as an upload into that level would need, and the
    // asset's own permissions allow writing it, as they would a file's being replaced by an upload.
    const viewedReplaceable =
        !!viewedEntry &&
        !viewedGroup &&
        !!section &&
        !!sectionAdapter.replace &&
        viewedChangeable &&
        takesUploads(section) &&
        allows("write", viewedEntry.permissions);

    // Whether the asset shown takes files into its parts (`PropertyDefinition.upload`): its adapter takes
    // them, and its library takes files and can be changed where it is, as Replace file needs, and the
    // asset's own permissions allow writing it.
    const viewedTakesParts =
        !!viewedEntry &&
        !viewedGroup &&
        !!section &&
        !!sectionAdapter.uploadPart &&
        viewedChangeable &&
        takesUploads(section) &&
        allows("write", viewedEntry.permissions);

    // The files being sent into the parts of the asset shown, waiting, under way or failed, which its
    // properties list under the part each goes into.
    const viewedPartUploads = useMemo(
        () =>
            viewedEntry && !viewedGroup
                ? uploads.items.filter(
                      (item): item is FileUploadItem =>
                          item.kind === "file" &&
                          item.adapter === sectionAdapter &&
                          item.partOf?.entry.id === viewedEntry.id &&
                          (item.status === "queued" || item.status === "uploading" || item.status === "failed"),
                  )
                : NO_PART_UPLOADS,
        [viewedEntry, viewedGroup, uploads.items, sectionAdapter],
    );

    // Opens the browser's file picker for files to go into a part of the asset shown, offering the types
    // the part takes, one or several as it says, which only opens from a click or a key press.
    const pickPart = (entry: FileEntry, definition: PropertyDefinition) => {
        const picker = partPickerRef.current;

        if (!section || !definition.upload || !picker) {
            return;
        }

        partTarget.current = {
            sectionId: section.id,
            entry,
            among: viewedTrail,
            part: partNameOf(definition),
            label: definition.label,
            upload: definition.upload,
        };
        picker.accept = definition.upload.accept ?? "";
        picker.multiple = !!definition.upload.multiple;
        picker.click();
    };

    const shownProcess =
        processStep && processStep.sectionId === sectionId && processStep.entry.id === viewedEntry?.id
            ? processStep
            : null;

    const viewedParent = viewedTrail.at(-1) ?? null;

    // What can be edited of the group shown: its library's form for it, where its adapter takes what it
    // holds and it can be changed.
    const viewedEdit = useMemo(
        () =>
            viewedEntry &&
            viewedGroup &&
            !!sectionAdapter.updateGroup &&
            viewedChangeable &&
            allows("write", viewedEntry.permissions)
                ? (section?.groupForm?.({ group: viewedEntry, parent: viewedParent }) ?? null)
                : null,
        [viewedEntry, viewedGroup, sectionAdapter, viewedChangeable, section, viewedParent],
    );

    const shownEdit =
        editStep && editStep.sectionId === sectionId && editStep.entry.id === viewedEntry?.id ? editStep : null;

    // After an app's action: what's open and what a search found, on this library's adapter, where what's
    // shown is, and what's kept of it, as the action may have changed any of them.
    const refreshForAction = useCallback(() => {
        if (viewedEntry) {
            propertiesCache.forgetDetails(viewedEntry, sectionAdapter);
        }

        relistAll(sectionAdapter, viewedElsewhere ? [viewedFolderId] : NO_FOLDER_IDS);
    }, [viewedEntry, viewedElsewhere, viewedFolderId, sectionAdapter, propertiesCache, relistAll]);

    // The app's actions for what's shown, none while a step is in the library's place, as what they'd act
    // on is under it.
    const actionGroups = useMemo(
        () =>
            !actions ||
            !section ||
            shownStep ||
            formingGroup ||
            shownProcess ||
            shownEdit ||
            shownMove ||
            shownFieldsEdit
                ? NO_ACTIONS
                : mediaToolbarGroups(actions, {
                      section,
                      adapter: sectionAdapter,
                      group: openGroup ?? null,
                      trail,
                      viewed: viewedEntry ? { entry: viewedEntry, trail: viewedTrail } : null,
                      choices: choices.map(handedCopy),
                      readOnly: !viewedChangeable,
                      refresh: refreshForAction,
                  }),
        [
            actions,
            section,
            shownStep,
            formingGroup,
            shownProcess,
            shownEdit,
            shownMove,
            shownFieldsEdit,
            sectionAdapter,
            openGroup,
            trail,
            viewedEntry,
            viewedTrail,
            choices,
            viewedChangeable,
            refreshForAction,
        ],
    );

    // The backend took it on: what was said of the asset before no longer stands, as it may have
    // failed, and its listings say how it stands now.
    // Said only once the backend has answered, as the step closing with the focus on Process says nothing
    // of it; left while it was sent, it may have been taken on all the same, which isn't known.
    const processSent = useCallback(
        (entry: FileEntry, taken: boolean) => {
            forgetStates(sectionAdapter, [entry.id]);
            relistAll(sectionAdapter);
            setProcessStep(null);

            if (taken) {
                announce(text.mediaProcessSent(isolate(entry.name)));
            }
        },
        [forgetStates, sectionAdapter, relistAll, announce, text],
    );

    // A group gone from where it was, by a delete or a move: any library left open inside it goes back to
    // where it was gone into from, the one shown at once, which the app keeping the location is asked to
    // replace, and what's kept of its listings goes, as their ids may mean nothing now.
    const leaveGroup = useCallback(
        (group: FileEntry, served: FileAdapter) => {
            const at = section && sectionAdapter === served ? trail.findIndex((walked) => walked.id === group.id) : -1;

            if (section && at !== -1) {
                goTo({ sectionId: section.id, trail: trail.slice(0, at) }, "replace");
            }

            setLevels((previous) =>
                Object.fromEntries(
                    Object.entries(previous).map(([id, open]) => {
                        const at = open.trail.findIndex((walked) => walked.id === group.id);

                        return [
                            id,
                            at === -1 || open.adapter !== served ? open : { ...open, trail: open.trail.slice(0, at) },
                        ];
                    }),
                ),
            );
            sections
                .filter((item) => adapterOf(item) === served)
                .forEach(({ id }) => store.forget(id, [group.id]));
        },
        [section, sectionAdapter, trail, goTo, sections, adapterOf, store],
    );

    // Deleted: gone from the library at once and from what's selected, wherever it was picked through
    // this adapter, and the folders it was in listed again, with the rest of its libraries, the one after
    // the first of them taking the focus when `index` says where that was, and said unless told otherwise,
    // as a failure saying what's left says it. A group goes with what's known to be in it: what was picked
    // among it, a library left open inside it, which goes back to where it was gone into from, and its
    // listings. What the app gave as `defaultValue` has no known level, so it stays for the backend to refuse.
    const entriesDeleted = useCallback(
        (gone: readonly FileEntry[], index: number | null, folderIds: readonly string[], say = true) => {
            if (gone.length === 0) {
                return;
            }

            const ids = new Set(gone.map(({ id }) => id));
            const groupIds = new Set(gone.filter(isGroup).map(({ id }) => id));
            const sameAdapter = (id: string) => {
                const from = sectionsById.get(id);

                return !!from && adapterOf(from) === sectionAdapter;
            };
            const wasIn = (item: Pick) => !!item.trail?.some(({ id }) => groupIds.has(id));

            setPicks((previous) => ({
                ...previous,
                items: previous.items.filter(
                    (item) => !(sameAdapter(item.sectionId) && (ids.has(item.asset.id) || wasIn(item))),
                ),
            }));
            gone.filter(isGroup).forEach((group) => leaveGroup(group, sectionAdapter));
            dropFromLevel(ids);
            setGoneHits((previous) => new Set([...previous, ...ids]));

            // What uploads and moves in the panels went into, or were about, has gone with it, so they're
            // neither shown nor tried again.
            const through = (trail: readonly FileEntry[]) => trail.some(({ id }) => ids.has(id));
            const uploaded = new Map(
                uploads.queue
                    .getItems()
                    .filter((upload) => upload.adapter === sectionAdapter)
                    .map((upload) => [upload.id, upload]),
            );

            setUploadLevels(
                (previous) =>
                    new Map(
                        [...previous].map(([id, level]): [number, UploadLevel] => {
                            const upload = uploaded.get(id);
                            const subject = upload && subjectOf(upload, level);
                            const lost =
                                !!upload &&
                                (subject && ids.has(subject.id) ? true : through(level.placed?.among ?? level.trail));

                            return [id, lost ? { ...level, lost } : level];
                        }),
                    ),
            );
            movePlaces.current.forEach((place, id) => {
                if (sameAdapter(place.fromId) && (through(place.trail) || through(place.fromTrail))) {
                    movePlaces.current.set(id, { ...place, lost: true });
                }
            });
            dropMoveNotice(sectionAdapter, ids);
            forgetStates(sectionAdapter, [...ids]);
            gone.forEach((entry) => propertiesCache.forgetDetails(entry, sectionAdapter));
            relistAll(sectionAdapter, folderIds);

            if (index !== null) {
                deletedAtRef.current = index;
            }

            if (say) {
                announce(text.deleteDone(gone.length, isolate(gone[0].name)));
            }
        },
        [
            sectionsById,
            adapterOf,
            leaveGroup,
            dropFromLevel,
            dropMoveNotice,
            forgetStates,
            propertiesCache,
            sectionAdapter,
            relistAll,
            uploads.queue,
            announce,
            text,
        ],
    );

    // The asset or group shown deleted: back to the library, the next one taking the focus.
    const assetDeleted = useCallback(
        (entry: FileEntry, index: number) => {
            entriesDeleted([entry], index, [viewedFolderId]);
            setViewing(null);
            setProcessStep(null);
            setMoveStep(null);
            setEditStep(null);
        },
        [entriesDeleted, viewedFolderId, setViewing],
    );

    // The folder an entry shown is in, and the groups it's at: the level open, or for one a search found
    // below it, the group its trail ends at.
    const partOf = useCallback(
        (id: string): Omit<FolderPart, "entries"> => {
            const among = placeOf(id);
            const holder = among.at(-1);

            return { among, source: { id: holder?.id ?? section?.rootId ?? "", name: holder?.name ?? section?.label ?? "" } };
        },
        [placeOf, section],
    );

    // Entries shown by the folder each is in, in the order shown, as the adapter takes entries sharing one.
    const partsOf = useCallback(
        (entries: readonly FileEntry[]) => {
            const parts = new Map<string, FolderPart>();

            entries.forEach((entry) => {
                const part = partOf(entry.id);
                const kept = parts.get(part.source.id);

                if (kept) {
                    kept.entries.push(entry);
                } else {
                    parts.set(part.source.id, { ...part, entries: [entry] });
                }
            });

            return [...parts.values()];
        },
        [partOf],
    );

    // Whether what holds an entry shown can be changed: the level open, as its listing says, or for one a
    // search found below it, the group it's in, as far as its trail says, and then the backend.
    const holderWritable = useCallback(
        (id: string) => {
            const among = placeOf(id);

            return among === trail ? writable : allows("write", among.at(-1)?.permissions);
        },
        [placeOf, trail, writable],
    );

    // Whether an entry shown can be moved now: it allows it, its folder can be changed, and it isn't on
    // its way somewhere already.
    const movable = useCallback(
        (entry: FileEntry) => allows("move", entry.permissions) && !movingIds.has(entry.id) && holderWritable(entry.id),
        [movingIds, holderWritable],
    );

    // Sends moves off into the level of a library (`into`) with these groups open, the one they're in or
    // another taking them, which what offers it has asked (`takesFrom`), so one adapter serves both. A
    // folder's entries are a move, as the adapter takes entries sharing one, those already there left;
    // they're gone from where they were at once, as what's on its way is. Browsing, they leave what's
    // selected too, as they leave the level.
    const queueMoves = (parts: readonly MovePart[], into: MediaSection, to: readonly FileEntry[]) => {
        const group = to.at(-1);
        const targetId = group?.id ?? into.rootId;
        const served = adapterOf(into);
        const sent = new Set<string>();
        const going = parts.filter(({ source, entries }) => source.id !== targetId && entries.length > 0);
        const batch: MoveBatch = {
            count: going.reduce((sum, { entries }) => sum + entries.length, 0),
            waiting: going.length,
            went: [],
        };

        going.forEach(({ from, among, source, entries }) => {
            const target = { id: targetId, name: movePlaceName(group, into, from) };
            const id = transfers.queue.add("move", served, served, entries, source, target, "keepBoth");

            movePlaces.current.set(id, { fromId: from.id, fromTrail: among, sectionId: into.id, trail: to, batch });
            entries.forEach((entry) => sent.add(entry.id));
        });

        if (browsing && sent.size > 0) {
            setPicks((previous) => ({
                ...previous,
                items: previous.items.filter((item) => !sent.has(item.asset.id)),
            }));
        }

        return sent;
    };

    // Sent off into the level of a library (`into`) with these groups open, from the move step, which only
    // offers those taking them: the asset or group shown, back to the library, or what's selected; the one
    // after the first of them takes the focus, as they're gone from here at once. The user stays here,
    // wherever they went.
    const startMove = (into: MediaSection, to: readonly FileEntry[]) => {
        if (!section || !shownMove) {
            return;
        }

        if (shownMove.levelKey === undefined) {
            if (!viewed) {
                return;
            }

            queueMoves(
                [
                    {
                        from: section,
                        among: viewedTrail,
                        source: { id: viewedFolderId, name: viewedParent?.name ?? section.label },
                        entries: [viewed.entry],
                    },
                ],
                into,
                to,
            );
            deletedAtRef.current = viewed.index;
            setViewing(null);
        } else {
            const entries = shownMove.entries.filter((entry) => !movingIds.has(entry.id));
            const first = shownEntries.findIndex(({ id }) => entries.some((entry) => entry.id === id));

            queueMoves(
                partsOf(entries).map((part) => ({ ...part, from: section })),
                into,
                to,
            );

            if (first !== -1) {
                deletedAtRef.current = first;
            }
        }

        setMoveStep(null);
        setEditStep(null);
    };

    // Dragging what's selected, or the one grabbed, onto a group or a step of the path moves it there, as
    // in a file manager: while browsing, where its library can be moved in, unless the app turned it off,
    // and while nothing covers the library.
    const dragsHere =
        browsing &&
        !disableDrag &&
        !!section &&
        !!sectionAdapter.move &&
        !section.readOnly &&
        !viewed &&
        !shownStep &&
        !formingGroup &&
        !selectionStep;

    // What a drag picks up: `carried`, by the folder each is in, when every one of them can be moved now.
    const dragSource = (grabbed: FileEntry, carried: readonly FileEntry[]): DragSource | null =>
        section && carried.length > 0 && carried.every(movable)
            ? { parts: partsOf(carried).map(({ among, entries }) => ({ section, trail: [...among], entries })), grabbed }
            : null;

    // Whether a library takes what's dragged, each part from the library it was listed in (`takesFrom`),
    // which isn't the one open if that changed under the drag, with a level that would (`holdsNoneOf`).
    const takesDragged = (library: MediaSection, { parts }: DraggedEntries) =>
        parts.every((part) => {
            const from = sectionsById.get(part.section.id);

            return (
                !!from &&
                part.adapter === adapterOf(library) &&
                !holdsNoneOf(library, part.entries) &&
                takesFrom(library, from, part.entries, adapter)
            );
        });

    // What's dropped on a group, a step of the path or the open level itself goes into that level of the
    // library open, and on a library in the list of them into its root, where it takes what's dragged, and by the move step's
    // rules: never into one of them or below one, nor where they all are already, with a group among them
    // only where the library says one can be, and not where the group, or the level's listing as far as
    // it's known, says nothing can be written. It always moves, whatever keys are held, as a library
    // holds an asset once; the backend has the final say. The user stays in the library open.
    const dropInto: DropInto = (dragged, _keys, targetSection, targetTrail) => {
        const library = sectionsById.get(targetSection.id);

        // The frame's own targets, whose ways are the groups as listed (`groupTargetOf`, `levelTargetAt`,
        // `libraryTargetOf`), are the only ones there are, so a way that isn't entries isn't one of them.
        if (!library || !targetTrail.every((ref): ref is FileEntry => "kind" in ref)) {
            return undefined;
        }

        const into: readonly FileEntry[] = targetTrail;
        const target = into.at(-1);
        const targetId = target?.id ?? library.rootId;
        const entries = dragged.parts.flatMap((part) => part.entries);
        const ids = new Set(entries.map(({ id }) => id));
        // The folder a part was in, by its own library, whose root is what an empty way means.
        const sourceOf = (part: (typeof dragged.parts)[number]) => ({
            id: part.trail.at(-1)?.id ?? part.section.rootId,
            name: part.trail.at(-1)?.name ?? part.section.label,
        });

        if (
            !takesDragged(library, dragged) ||
            into.some(({ id }) => ids.has(id)) ||
            dragged.parts.every((part) => sourceOf(part).id === targetId) ||
            (entries.some(isGroup) && !(groupRule(library, target ?? null) ?? true)) ||
            !allows("write", target?.permissions, store.get(folderKey(library.id, targetId))?.permissions)
        ) {
            return undefined;
        }

        return {
            copy: false,
            run: () => {
                const first = shownEntries.findIndex(({ id }) => ids.has(id));
                const focused = !!panelRef.current?.contains(document.activeElement);
                const sent = queueMoves(
                    dragged.parts.flatMap((part) => {
                        const from = sectionsById.get(part.section.id);

                        // The frame's own drag, whose ways are the groups as listed (`dragSource`).
                        const among = part.trail.filter((ref): ref is FileEntry => "kind" in ref);

                        return from ? [{ from, among, source: sourceOf(part), entries: part.entries }] : [];
                    }),
                    library,
                    into,
                );

                // The one dragged had the focus, and is gone from here with the rest, so the one now in
                // the first one's place takes it.
                if (sent.size > 0 && first !== -1 && focused) {
                    deletedAtRef.current = first;
                }
            },
        };
    };

    const drag = useEntryDrag(
        adapter,
        dropInto,
        NO_UPLOADS_INTO,
        (dragged) => (dragged.parts.every((part) => !!part.adapter.move) ? "move" : null),
        frameRef,
    );
    const draggedIds = drag.context.dragged?.get(sectionAdapter);
    const dragging = !!drag.context.dragged;
    // Whether files dragged in from outside may open another library: not over an asset or a step, which
    // would go with what's filled in.
    const filesGoOn = !viewed && !shownStep && !formingGroup && !selectionStep;

    // Whether a library may take what's dragged, the entries or files from outside, at one of its levels.
    const takesDrag = (library: MediaSection) =>
        drag.dragged
            ? takesDragged(library, drag.dragged)
            : filesGoOn && takesUploads(library) && !!adapterOf(library).upload;

    // Where the open library shows its root, whole, which is where a drag resting on its own row goes.
    const atRoot = trail.length === 0 && !searching;

    // Where the libraries don't dock, a drag resting on the button opening their drawer opens it for that
    // drag, so what's dragged can be dropped on a library or rest on one to go into it, while there's one
    // to go to from here.
    const openLibrariesForDrag = () => {
        if (
            !librariesOpen &&
            sections.some((library) => takesDrag(library) && !(atRoot && library.id === sectionId))
        ) {
            setLibrariesForDrag(true);
            setLibrariesOpen(true);
        }
    };

    const endLibrariesForDrag = () => {
        if (librariesForDrag) {
            setLibrariesForDrag(false);
            setLibrariesOpen(false);
        }
    };

    // However a drag of entries ends, dropped anywhere or called off, mouse or touch. Files dragged in
    // from outside end with the drop, or by leaving the frame (its handlers).
    const wasDragging = useRef(false);

    useEffect(() => {
        if (wasDragging.current && !dragging) {
            endLibrariesForDrag();
        }

        wasDragging.current = dragging;
    });

    // A library in the list of them, as somewhere what's dragged can go: its root.
    const libraryTargetOf = (library: MediaSection): DropTarget => ({ key: library.id, section: library, trail: [] });

    // A drag resting on a library that may take what's dragged opens it at its root, the open one too,
    // from inside a group or a search, the drag going on there, so any of its groups can be reached, and
    // the drawer gives way to it, the focus in it going back to its button.
    const holdLibrary = (library: MediaSection) => {
        if (!takesDrag(library)) {
            return;
        }

        if (librariesOpen && librariesRef.current?.contains(document.activeElement)) {
            librariesOpenerRef.current?.focus();
        }

        setLibrariesForDrag(false);
        setLibrariesOpen(false);

        if (library.id !== sectionId || !atRoot) {
            levelFocusRef.current = {
                key: `${library.id}/${library.rootId}`,
                // Back at its own root, the group left takes the focus, as on going up to it.
                groupId: library.id === sectionId ? (trail[0]?.id ?? null) : null,
                waited: false,
            };
            leaveFor(library, NO_TRAIL);
        }
    };

    // A mouse drag from an asset or group carries what's selected when it's among it, or else it alone,
    // selected alone first, as a file manager's does.
    const startDrag = (index: number, event: DragEvent) => {
        const entry = shownEntries[index];

        drag.context.start(event, () => {
            if (!entry) {
                return null;
            }

            if (selectedIds.has(entry.id)) {
                return dragSource(entry, shownSelected);
            }

            press(index, NO_MODIFIERS);

            return dragSource(entry, [entry]);
        });
    };

    // A long-press on an asset or group, by touch or pen: it starts the selection mode with it selected
    // alone, or in it adds it, keeping it there, so the finger moving on drags what's selected, as the
    // file manager's does.
    const holdAt = (index: number, held: HeldPress) => {
        const entry = shownEntries[index];

        if (!entry) {
            return;
        }

        const carried = selecting
            ? selectedIds.has(entry.id)
                ? shownSelected
                : [...shownSelected, entry]
            : [entry];

        if (!selecting) {
            press(index, NO_MODIFIERS);
        } else if (!selectedIds.has(entry.id)) {
            press(index, { toggle: true, range: false });
        }

        setSelectingAt(levelKey);

        if (dragsHere) {
            drag.context.touch(held, () => dragSource(entry, carried));
        }
    };

    // A group shown, as somewhere what's dragged can go, by its index, and a step of the path, by how
    // many groups of the way it has open.
    const groupTargetOf = (index: number): DropTarget | undefined => {
        const entry = shownEntries[index];

        return entry && isGroup(entry) && section
            ? { key: entry.id, section, trail: [...placeOf(entry.id), entry] }
            : undefined;
    };
    const levelTargetAt = (depth: number): DropTarget => ({
        key: `${LEVEL_KEY}${depth}`,
        section: section ?? NO_SECTION,
        trail: trail.slice(0, depth),
    });
    // The level open, anywhere in it but on a group, which takes what isn't in it: from another library or
    // level, gone into under the drag, or from below it, as a search found it.
    const openTarget = levelTargetAt(trail.length);

    // What's selected while browsing, at the library's foot: whether it can be moved, all of it, there
    // being somewhere to go, in its library or in another taking it, and deleted, all of it, and the
    // question before deleting it.
    const selectionGoesHere =
        trail.length > 0 ||
        shownSelected.some(({ id }) => placeOf(id) !== trail) ||
        leveled.some((entry) => isGroup(entry) && !selectedIds.has(entry.id));
    const selectionMovable =
        shownSelected.length > 0 &&
        !!section &&
        !!sectionAdapter.move &&
        !section.readOnly &&
        shownSelected.every(movable) &&
        (selectionGoesHere || librariesTaking(groups, section, shownSelected, adapter).length > 0);
    const selectionDeletable =
        shownSelected.length > 0 &&
        !!section &&
        !!sectionAdapter.delete &&
        !section.readOnly &&
        shownSelected.every(
            (entry) => allows("delete", entry.permissions) && !movingIds.has(entry.id) && holderWritable(entry.id),
        );
    // The fields what's selected shares that can be changed together, while its library can change and
    // none of it is on its way elsewhere, as a move holds what it moves.
    const selectionFields = useMemo(
        () =>
            browsing &&
            shownSelected.length > 0 &&
            section &&
            !section.readOnly &&
            (sectionAdapter.updateManyProperties || sectionAdapter.updateProperties) &&
            shownSelected.every(({ id }) => !movingIds.has(id))
                ? fieldsForMany(shownSelected, definitionsOf)
                : NO_FIELDS,
        [browsing, shownSelected, section, sectionAdapter, movingIds, definitionsOf],
    );
    const [deleteAsk, setDeleteAsk] = useState<DeleteAsk | null>(null);
    const shownDeleteAsk = browsing && deleteAsk?.levelKey === levelKey ? deleteAsk : null;
    const barShown = browsing && shownSelected.length > 0 && !viewed && !shownStep && !formingGroup && !selectionStep;

    // The question goes with the bar, as what's selected has gone or something covers the library, so it
    // never comes back later about what was selected then.
    if (deleteAsk && !barShown) {
        setDeleteAsk(null);
    }
    const editButtonRef = useRef<HTMLButtonElement>(null);
    const moveButtonRef = useRef<HTMLButtonElement>(null);
    const deleteButtonRef = useRef<HTMLButtonElement>(null);
    // The bar's button the focus goes back to, once the step or the question it opened has gone.
    const barFocusRef = useRef<"edit" | "move" | "delete" | null>(null);

    useLayoutEffect(() => {
        const back = barFocusRef.current;

        if (back === null || !barShown || shownDeleteAsk) {
            return;
        }

        barFocusRef.current = null;
        ({ edit: editButtonRef, move: moveButtonRef, delete: deleteButtonRef })[back].current?.focus();
    });

    const editFields =
        selectionFields.length > 0 && section
            ? () =>
                  setFieldsEdit({
                      sectionId: section.id,
                      levelKey,
                      entries: shownSelected,
                      groups: selectionFields,
                  })
            : undefined;

    const closeFieldsEdit = () => {
        barFocusRef.current = "edit";
        setFieldsEdit(null);
    };

    // Some or all of what was asked saved: their details asked for again as they're shown, and the
    // library listed again, a search through it asked again, as a backend may change what it lists of
    // them; all of it, it's said, and what's selected stays, to go on with.
    const fieldsSaved = (went: readonly FileEntry[], done: boolean) => {
        went.forEach((entry) => propertiesCache.forgetDetails(entry, sectionAdapter));
        reloadLibrary();

        if (done && shownFieldsEdit) {
            const { entries } = shownFieldsEdit;

            announce(text.mediaFieldsSaved(entries.length, isolate(entries[0]?.name ?? "")));
            closeFieldsEdit();
        }
    };

    // Left while it was being saved, which the backend may have done some of by then.
    const fieldsLeft = (entries: readonly FileEntry[]) => {
        entries.forEach((entry) => propertiesCache.forgetDetails(entry, sectionAdapter));
        reloadLibrary();
    };

    const askDelete = selectionDeletable
        ? () => setDeleteAsk({ levelKey, groups: partsOf(shownSelected).map(({ entries }) => entries) })
        : undefined;

    const closeDeleteAsk = () => {
        barFocusRef.current = "delete";
        setDeleteAsk(null);
    };

    // Some or all of what was asked gone: out of the library at once, the one after the first of them
    // taking the focus once it's all gone, and said then; refused partway, the question stays for the
    // rest, saying what's left.
    const selectionDeleted = (went: FileEntry[], done: boolean) => {
        const ids = new Set(went.map(({ id }) => id));
        const first = shownEntries.findIndex(({ id }) => ids.has(id));

        entriesDeleted(
            went,
            done && first !== -1 ? first : null,
            partsOf(went).map(({ source }) => source.id),
            done,
        );

        if (done) {
            setDeleteAsk(null);
        }
    };

    const moveSelection =
        selectionMovable && section
            ? () =>
                  setMoveStep({
                      sectionId: section.id,
                      entries: shownSelected,
                      levelKey,
                      atLibraries: !selectionGoesHere,
                  })
            : undefined;

    const closeMove = () => {
        if (shownMove?.levelKey !== undefined) {
            barFocusRef.current = "move";
        }

        setMoveStep(null);
    };

    // Whether a move under way through an adapter is taking any of these entries.
    const onTheWay = (served: FileAdapter, ids: ReadonlySet<string>) =>
        transfers.items.some(
            (item) => isMoving(item) && item.adapter === served && item.entries.some(({ id }) => ids.has(id)),
        );

    // An upload that failed or was cancelled can be tried again while what it goes to is known, and not on
    // its way elsewhere, when its id may be about to change, and its library, which a move may have made
    // another one, is there, served as it was, and takes it.
    const canRetryUpload = (item: UploadItem) => {
        const level = uploadLevels.get(item.id);

        if (!level) {
            return true;
        }

        const library = sectionsById.get(level.sectionId);
        const target = item.kind === "folder" ? item.entry : (item.replaces ?? item.partOf?.entry);
        // What a part takes is its property's to say, and a folder's files are left out one by one.
        const whole = item.kind === "folder" || !!item.partOf;

        return (
            !level.lost &&
            !!library &&
            adapterOf(library) === item.adapter &&
            (whole ? takesUploads(library) : takesFile(library, item.file)) &&
            !onTheWay(item.adapter, new Set([...level.trail.map(({ id }) => id), ...(target ? [target.id] : [])]))
        );
    };

    // Uploads follow what a move took elsewhere (`to`), or what was saved under another id where it is
    // (`null`), by the ids they had, each with what it is now when that's known: where each is
    // (`uploadLevels`), by the asset whose file it replaced, or went into a part of, the one the backend
    // had already or put elsewhere, or the group made of a folder, or else by the level it went into,
    // should that be one of them or in one; what's still to be sent or tried again; and in another library,
    // the rules it goes by.
    const followUploads = (
        served: FileAdapter,
        nowOf: ReadonlyMap<string, FileEntry | undefined>,
        to: (MovePlace & { folder: FolderRef }) | null,
    ) => {
        const levelAfter = (upload: UploadItem, level: UploadLevel): UploadLevel => {
            const { placed } = level;
            const subject = subjectOf(upload, level);
            const before = placed?.among ?? level.trail;
            const now = subject && nowOf.get(subject.id);
            const itself = !!subject && nowOf.has(subject.id);
            // In a group with another id, what's in it may have others too, so only the group is known, in
            // which the queue finds the one made of a folder again by its name.
            const way = itself
                ? now && (to?.trail ?? before)
                : trailAfter(before, nowOf, to?.trail, !!subject && upload.kind !== "folder");

            if (level.lost || (way === undefined && !itself)) {
                return level;
            }

            if (!way) {
                return { ...level, lost: true };
            }

            const listedIn = to?.sectionId ?? level.sectionId;

            return placed
                ? { ...level, sectionId: listedIn, placed: { ...placed, entry: now ?? placed.entry, among: way } }
                : {
                      ...level,
                      sectionId: listedIn,
                      trail: way,
                      folderId: way.at(-1)?.id ?? sectionsById.get(listedIn)?.rootId ?? level.folderId,
                  };
        };
        const sentOut = new Map(
            uploads.queue
                .getItems()
                .filter((upload) => upload.adapter === served)
                .map((upload) => [upload.id, upload]),
        );

        sentOut.forEach((upload, id) => {
            const level = uploadLevels.get(id);
            const library = level && sectionsById.get(levelAfter(upload, level).sectionId);

            // What a part takes is its property's to say, in any library.
            if (library && library.id !== level.sectionId && !(upload.kind === "file" && upload.partOf)) {
                const patterns = uploadPatterns(library);

                uploads.queue.changeRules(id, {
                    accepts: (file) => takesFile(library, file),
                    refusal: patterns
                        ? text.uploadTypesOnly(isolate(library.label), describeAccepted(patterns))
                        : undefined,
                    makeFolder: groupMaker(library, served, text.mediaGroupRefusedIn),
                });
            }
        });
        setUploadLevels(
            (previous) =>
                new Map(
                    [...previous].map(([id, level]): [number, UploadLevel] => {
                        const upload = sentOut.get(id);

                        return [id, upload ? levelAfter(upload, level) : level];
                    }),
                ),
        );
        uploads.queue.follow(served, nowOf, to ? { folder: to.folder, entry: to.trail.at(-1) } : undefined);
    };

    // So do the other moves in the panel, where they go and where they're from, to be tried again there.
    // One from a group with another id isn't, as the ids of what it takes may be others too.
    const followMoves = (
        served: FileAdapter,
        nowOf: ReadonlyMap<string, FileEntry | undefined>,
        to: MovePlace | null,
    ) =>
        movePlaces.current.forEach((place, id) => {
            const from = sectionsById.get(place.fromId);

            if (place.lost || !from || adapterOf(from) !== served) {
                return;
            }

            const goes = trailAfter(place.trail, nowOf, to?.trail);
            const leaves = trailAfter(place.fromTrail, nowOf, to?.trail, true);

            movePlaces.current.set(id, {
                ...place,
                sectionId: (goes && to?.sectionId) ?? place.sectionId,
                trail: goes ?? place.trail,
                fromId: (leaves && to?.sectionId) ?? place.fromId,
                fromTrail: leaves ?? place.fromTrail,
                lost: goes === null || leaves === null,
            });
        });

    // A failed move can be asked for again while both its libraries are there, served and rooted as they
    // were, the one it goes to still taking what the other holds, the groups it goes to and is from are
    // known, and none of it, nor those, is on its way already.
    const canRetryMove = (item: TransferItem) => {
        const place = movePlaces.current.get(item.id);
        const from = place && sectionsById.get(place.fromId);
        const into = place && sectionsById.get(place.sectionId);

        if (!place || place.lost || !from || !into) {
            return false;
        }

        const ids = new Set([...item.entries, ...place.trail, ...place.fromTrail].map(({ id }) => id));

        return (
            adapterOf(into) === item.adapter &&
            (place.trail.length > 0 || into.rootId === item.target.id) &&
            (place.fromTrail.length > 0 || from.rootId === item.source.id) &&
            takesFrom(into, from, item.entries, adapter) &&
            !onTheWay(item.adapter, ids)
        );
    };

    // Asked for again, into the same level, wherever that is now, for what of it didn't go, as the panel
    // names it: what went before it failed is there already, and what its folder doesn't list any more,
    // when it's listed, was moved or deleted since.
    const retryMove = (item: TransferItem) => {
        const place = movePlaces.current.get(item.id);
        const from = place && sectionsById.get(place.fromId);
        const into = place && sectionsById.get(place.sectionId);

        if (!place || !from || !into || !canRetryMove(item)) {
            return;
        }

        const group = place.trail.at(-1);
        const went = new Set(item.went.map(({ entry }) => entry.id));
        const listing = store.get(folderKey(place.fromId, item.source.id));
        const listedIds = listing?.entries && !listing.partial && new Set(listing.entries.map(({ id }) => id));
        const left = item.entries.filter(({ id }) => !went.has(id) && (!listedIds || listedIds.has(id)));

        transfers.queue.forget(item.id);
        movePlaces.current.delete(item.id);

        if (left.length === 0) {
            return;
        }

        const id = transfers.queue.add(
            "move",
            item.adapter,
            item.targetAdapter,
            left,
            item.source,
            { id: group?.id ?? into.rootId, name: movePlaceName(group, into, from) },
            item.conflict,
        );

        movePlaces.current.set(id, { ...place, batch: { count: left.length, waiting: 1, went: [] } });
    };

    const clearMoves = () => {
        transfers.queue.clear();

        const kept = new Set(transfers.queue.getItems().map(({ id }) => id));

        movePlaces.current.forEach((_, id) => !kept.has(id) && movePlaces.current.delete(id));
    };

    // A move ended: the levels it touched are listed again, whatever came of it once it reached the
    // backend. What of it went, all of it once it's done, or what the adapter reported before it failed
    // or was called off, is gone from where it was, and what's selected of it follows it there, with the
    // entry as it now is: without one its id may be dead, so it's dropped, as are the picks inside a group
    // whose id changed, those inside one keeping its own staying, with the way to them through where it
    // went. A pick of the library it left is one of the library it went to from then on, whose form then
    // judges what's filled in, or gives its defaults while nothing was. The way there is only known in
    // that library, so a third one's picks, which lists the same asset, just don't know their level.
    useLayoutEffect(() => {
        moveEnded.current = (item, outcome, _items, made) => {
            const place = movePlaces.current.get(item.id);
            // Each entry given with what it became, `made` being one for each, in their order, as they
            // were all kept both.
            const went = item.entries.flatMap((entry, index) => {
                const reported = item.went.find((each) => each.entry.id === entry.id);

                if (outcome !== "done" && !reported) {
                    return [];
                }

                const now = (made && made.length === item.entries.length ? made[index] : undefined) ?? reported?.made;

                return [{ entry, now }];
            });
            const [first] = item.entries;

            if (place) {
                place.batch.waiting -= 1;
                place.batch.went.push(...went);
            }

            // What was sent together is said once, as the last of it ends, and shown over the library, with
            // Show going to where it went, as the user stays where they are.
            const sayMoved = () => {
                if (!place || place.batch.waiting > 0 || place.batch.went.length === 0) {
                    return false;
                }

                const { count, went: gone } = place.batch;
                const target = isolate(item.target.name);
                const message =
                    gone.length < count
                        ? text.movePartlyDone(gone.length, count, target)
                        : text.moveDone(count, isolate((gone[0].now ?? gone[0].entry).name), target);

                announce(message);
                setMoveNotice((previous) => ({
                    id: (previous?.id ?? 0) + 1,
                    message,
                    adapter: item.adapter,
                    place,
                    targetId: item.target.id,
                    entries: gone.flatMap(({ now }) => now ?? []),
                }));

                return true;
            };

            if (outcome !== "failed") {
                movePlaces.current.delete(item.id);
            }

            if (outcome !== "cancelled" || item.status === "running") {
                relistAll(item.adapter, [item.source.id, item.target.id]);
            }

            if (went.length === 0) {
                if (!sayMoved() && outcome === "failed") {
                    announce(
                        text.moveFailedNotice(item.entries.length, isolate(first.name), isolate(item.target.name)),
                    );
                }

                return;
            }

            const nowOf = new Map(went.map(({ entry, now }) => [entry.id, now]));
            // The groups among them, each keeping its own id or not, and where what's picked inside it now is.
            const groupsWent = went.filter(({ entry }) => isGroup(entry));
            const levelFor = (listedIn: string): { sectionId: string; trail: readonly FileEntry[] | undefined } =>
                place && (listedIn === place.fromId || listedIn === place.sectionId)
                    ? { sectionId: place.sectionId, trail: place.trail }
                    : { sectionId: listedIn, trail: undefined };
            // A pick as the move leaves it: the same one when it wasn't moved, none when its id may be dead.
            const followed = (pick: Pick): Pick | null => {
                const from = sectionsById.get(pick.sectionId);

                if (!from || adapterOf(from) !== item.adapter) {
                    return pick;
                }

                if (nowOf.has(pick.asset.id)) {
                    const now = nowOf.get(pick.asset.id);

                    return now ? { ...pick, ...levelFor(pick.sectionId), asset: now } : null;
                }

                for (const { entry, now } of groupsWent) {
                    const at = pick.trail?.findIndex(({ id }) => id === entry.id) ?? -1;

                    if (at !== -1 && pick.trail) {
                        const { sectionId: into, trail: to } = levelFor(pick.sectionId);

                        return now && now.id === entry.id
                            ? { ...pick, sectionId: into, trail: to && [...to, now, ...pick.trail.slice(at + 1)] }
                            : null;
                    }
                }

                return pick;
            };
            if (place) {
                followUploads(item.adapter, nowOf, { ...place, folder: item.target });
                followMoves(item.adapter, nowOf, place);
            }

            const moved = picks.items.flatMap((pick) => {
                const next = followed(pick);

                return next && next !== pick
                    ? [{ before: pickKey(pick), after: pickKey(next), itself: nowOf.has(pick.asset.id) }]
                    : [];
            });
            const renamed = moved.filter(({ before, after }) => before !== after);

            // One picked, or in a group, of which the adapter didn't say what it is now.
            const untold = new Set(went.flatMap(({ entry, now }) => (now ? [] : entry.id)));

            if (
                picks.items.some(
                    (pick) =>
                        followed(pick) === null &&
                        (untold.has(pick.asset.id) || !!pick.trail?.some(({ id }) => untold.has(id))),
                )
            ) {
                warnOfUnknownMove("MediaManager");
            }

            // Each goes on being known by what it was, and one picked later under the key it had, as a file
            // uploaded under its name may have its id, by something of its own.
            if (renamed.length > 0) {
                const count = (identityCount.current += 1);

                setIdentities(
                    (previous) =>
                        new Map<string, string>([
                            ...previous,
                            ...renamed.map(({ before }) => [before, `${before}\u0000${count}`] as const),
                            ...renamed.map(({ before, after }) => [after, previous.get(before) ?? before] as const),
                        ]),
                );
            }

            // The app is told of those moved themselves as the move made them, as a level they went into
            // that's open hasn't been listed since; those inside a group are as they were.
            landedRef.current = new Set([
                ...landedRef.current,
                ...moved.flatMap(({ after, itself }) => (itself ? after : [])),
            ]);
            setPicks((previous) => ({
                ...previous,
                items: previous.items.flatMap((pick) => followed(pick) ?? []),
            }));

            // What's shown in the library's place, opened while it was on its way, is shown where it went,
            // or gone into another library, or somewhere not known, it's back to the library left, as the
            // user stays there.
            if (viewing) {
                const shown: Pick = {
                    sectionId: viewing.sectionId,
                    asset: viewing.entry,
                    values: NO_VALUES,
                    trail: viewing.among ?? (viewing.sectionId === sectionId ? trail : undefined),
                };
                const next = followed(shown);

                if (next?.trail && next !== shown && next.sectionId === viewing.sectionId) {
                    setViewing({ sectionId: next.sectionId, entry: next.asset, among: next.trail });
                } else if (next !== shown) {
                    if (panelRef.current?.querySelector("section")?.contains(document.activeElement)) {
                        deletedAtRef.current = Math.max(viewed?.index ?? 0, 0);
                    }

                    setViewing(null);
                    setProcessStep(null);
                    setMoveStep(null);
                    setEditStep(null);
                }
            }

            groupsWent.forEach(({ entry }) => leaveGroup(entry, item.adapter));
            setGoneHits((previous) => new Set([...previous, ...nowOf.keys()]));

            // Gone from here at once, as what's on its way was, until the listing comes back without it.
            if (item.source.id === folderId && item.adapter === sectionAdapter) {
                dropFromLevel(nowOf.keys());
            }

            // Nor does what was said of an asset before under the id it has now, as a backend whose ids are
            // paths gives one back to what's moved back.
            forgetStates(item.adapter, [...nowOf.keys(), ...went.flatMap(({ now }) => now?.id ?? [])]);
            went.forEach(({ entry }) => propertiesCache.forgetDetails(entry, item.adapter));
            dropMoveNotice(item.adapter, new Set(nowOf.keys()));
            sayMoved();
        };
    });

    // Saved: the group as it now is takes its place in any way through it and what's selected inside it,
    // or with an id of its own now, those go, as what's inside may have new ids too. What's shown of it is
    // asked for again, and it's listed again.
    const groupEdited = (group: FileEntry, now: FileEntry | undefined) => {
        const swapped = (trail: readonly FileEntry[]) =>
            now && trail.some(({ id }) => id === group.id)
                ? trail.map((walked) => (walked.id === group.id ? now : walked))
                : trail;
        const inGroup = (trail: readonly FileEntry[] | undefined) => !!trail?.some(({ id }) => id === group.id);
        const sameAdapter = (id: string) => {
            const from = sectionsById.get(id);

            return !!from && adapterOf(from) === sectionAdapter;
        };

        if (now && now.id !== group.id) {
            setPicks((previous) => ({
                ...previous,
                items: previous.items.filter((pick) => !(sameAdapter(pick.sectionId) && inGroup(pick.trail))),
            }));
            leaveGroup(group, sectionAdapter);
        } else if (now) {
            const shown = swapped(trail);

            setPicks((previous) => ({
                ...previous,
                items: previous.items.map((pick) =>
                    sameAdapter(pick.sectionId) && pick.trail ? { ...pick, trail: swapped(pick.trail) } : pick,
                ),
            }));

            // The app is told only of a new name, which is all it sees of a way through a library.
            if (section && shown !== trail) {
                goTo({ sectionId: section.id, trail: shown }, "replace");
            }

            setLevels((previous) =>
                Object.fromEntries(
                    Object.entries(previous).map(([id, open]) => [
                        id,
                        open.adapter === sectionAdapter ? { ...open, trail: swapped(open.trail) } : open,
                    ]),
                ),
            );
        }

        if (now) {
            const saved = new Map([[group.id, now]]);

            followUploads(sectionAdapter, saved, null);
            followMoves(sectionAdapter, saved, null);
        }

        dropMoveNotice(sectionAdapter, new Set([group.id]));
        propertiesCache.forgetDetails(group, sectionAdapter);
        relistAll(sectionAdapter);
        setEditStep(null);

        if (now) {
            setViewedValue((current) =>
                current?.entry.id === group.id
                    ? { ...current, entry: now, trail: current.trail && swapped(current.trail) }
                    : current,
            );
            setInsideOf((inside) => (inside === group.id ? now.id : inside));
        }

        announce(text.mediaGroupSaved(isolate((now ?? group).name)));
    };

    const closeNewGroup = () => {
        setCreatingAt(null);
        newGroupRef.current?.focus();
    };

    // Made: listed where it is, with what was over the level gone, so it shows; its details open next,
    // for the rest of what the app defines, or with none, its tile takes the focus once it's listed.
    const groupCreated = (group: FileEntry) => {
        if (!section) {
            return;
        }

        setCreatingAt(null);
        stopSearching();
        relistAll(sectionAdapter);
        announce(text.mediaGroupCreated(isolate(group.name)));

        // A form has asked what it has to, so there's nothing to go on filling in.
        if (hasDetails && !newGroupForm) {
            setViewing({ sectionId: section.id, entry: group, among: trail });
        } else {
            createdRef.current = group.id;
            newGroupRef.current?.focus();
        }
    };

    // How many are selected, of how many may be, and that there's no room left, once there's exactly
    // none: past it, what holds Choose back says more.
    const count = choices.length;
    const limited = limit !== Infinity;
    const selectedText = limited
        ? text.mediaSelectedOf(formatNumber(count), formatNumber(limit))
        : count > 0
          ? text.mediaSelected(count)
          : undefined;
    const badge = limited
        ? text.mediaCountOf(formatNumber(count), formatNumber(limit))
        : multiple && count > 0
          ? formatNumber(count)
          : undefined;
    const limitNote = count === limit ? text.mediaChoicesFull : undefined;

    const shownMoves = transfers.items.filter((item) => item.shown);

    // What the app's `apiRef` does, as of the latest render, which its methods, the same while mounted, call.
    const api = useRef<MediaManagerApi | null>(null);

    useLayoutEffect(() => {
        api.current = {
            navigate: ({ sectionId: id, trail: way }) => {
                const target = sectionsById.get(id);

                if (!target) {
                    return false;
                }

                leaveFor(target, way ?? rememberedTrail(target));

                return true;
            },
            view: (entry, at) => {
                const target = at ? sectionsById.get(at.sectionId) : section;
                const elsewhere = !!at && (target !== section || !sameTrail(at.trail, trail));

                if (!target || (isGroup(entry) && !(elsewhere ? groupOpensIn(target) : opensGroups))) {
                    return false;
                }

                if (at) {
                    goTo({ sectionId: target.id, trail: at.trail });
                    stopSearching();
                }

                setViewing({ sectionId: target.id, entry, among: at ? at.trail : placeOf(entry.id) });
                setUploadStep(null);
                setProcessStep(null);
                setMoveStep(null);
                setEditStep(null);
                setCreatingAt(null);

                return true;
            },
            closeView: () => {
                if (viewing) {
                    closeAsset();
                }
            },
            search: (typed, given) => {
                if (!searchable) {
                    return false;
                }

                openSearch(typed, given);

                return true;
            },
            closeSearch,
            select: (next) =>
                setPicks((previous) => ({
                    items: picksGiven(
                        typeof next === "function"
                            ? next(choicesOfRef.current(previous.items).map(handedCopy))
                            : next,
                        previous.items,
                    ),
                    anchor: null,
                })),
            choose: () => {
                if (!onChoose || chooseHeld || choices.length === 0) {
                    return false;
                }

                handOver(choices);

                return true;
            },
            upload: (files) => {
                if (!takesFiles || formingGroup || shownStep || selectionStep || viewing?.fromInside) {
                    return false;
                }

                if (files) {
                    askUpload({ files: [...files], folders: [] });
                } else {
                    pickerRef.current?.click();
                }

                return true;
            },
            uploadFolder: () => {
                if (
                    !takesFolders ||
                    !foldersPickable ||
                    formingGroup ||
                    shownStep ||
                    selectionStep ||
                    viewing?.fromInside
                ) {
                    return false;
                }

                pickFolder();

                return true;
            },
            refresh: (folderIds, options) => {
                const served = options?.adapter;

                setChanges((count) => count + 1);
                sections.forEach((item) => {
                    if (!served || adapterOf(item) === served) {
                        store.relist(item.id, adapterOf(item), folderIds);
                    }
                });

                if (viewedEntry && (!served || served === sectionAdapter)) {
                    propertiesCache.forgetDetails(viewedEntry, sectionAdapter);
                }
            },
            focus: () => {
                const panel = panelRef.current;
                const over = panel
                    ? Array.from(panel.querySelectorAll<HTMLElement>(":scope > section")).at(-1)
                    : undefined;
                // Only in the library itself, as a finished move's notice is in the panel too, whose
                // buttons go with it.
                const library = libraryRef.current;
                const target =
                    over ??
                    library?.querySelector<HTMLElement>('[role="listbox"] [role="option"][tabindex="0"]') ??
                    library?.querySelector<HTMLElement>("button, [tabindex='0']") ??
                    groupDetailsRef.current ??
                    searchButtonRef.current;

                target?.focus();
            },
        };
    });

    useImperativeHandle(
        apiRef,
        (): MediaManagerApi => ({
            navigate: (target) => api.current?.navigate(target) ?? false,
            view: (entry, at) => api.current?.view(entry, at) ?? false,
            closeView: () => api.current?.closeView(),
            search: (typed) => api.current?.search(typed) ?? false,
            closeSearch: () => api.current?.closeSearch(),
            select: (next) => api.current?.select(next),
            choose: () => api.current?.choose() ?? false,
            upload: (files) => api.current?.upload(files) ?? false,
            uploadFolder: () => api.current?.uploadFolder() ?? false,
            refresh: (folderIds, options) => api.current?.refresh(folderIds, options),
            focus: () => api.current?.focus(),
        }),
        [],
    );

    // Show on a finished move's notice: the level it went into, in its library, while that's there, served
    // and rooted as it was, with what went selected while browsing, and the first of it taking the focus.
    // Not where that level is now unknown, as a group on the way to it went while the move was running.
    const noticeLibrary = moveNotice ? sectionsById.get(moveNotice.place.sectionId) : undefined;
    const showsMoved =
        !!moveNotice &&
        !!noticeLibrary &&
        !moveNotice.place.lost &&
        adapterOf(noticeLibrary) === moveNotice.adapter &&
        (moveNotice.place.trail.length > 0 || noticeLibrary.rootId === moveNotice.targetId);

    const showMoved = () => {
        if (!moveNotice || !noticeLibrary || !showsMoved) {
            return;
        }

        const { place, entries } = moveNotice;
        const [first] = entries;

        levelFocusRef.current = {
            key: `${noticeLibrary.id}/${place.trail.at(-1)?.id ?? noticeLibrary.rootId}`,
            groupId: first?.id ?? null,
            waited: false,
        };
        closeMoveNotice();
        setChosenOverlay(false);
        // Should it be the level already open, what it was asking about was selected before this.
        setDeleteAsk(null);
        leaveFor(noticeLibrary, place.trail);

        if (browsing && first) {
            setPicks({
                items: entries.map((asset) => ({
                    sectionId: noticeLibrary.id,
                    asset,
                    values: NO_VALUES,
                    trail: place.trail,
                })),
                anchor: { sectionId: noticeLibrary.id, id: first.id },
            });
        }
    };

    // The notice going with the focus in it: to what's shown, or left for what Show goes to, once it's
    // listed, which only takes it from nothing.
    const focusFromNotice = () => {
        if (!levelFocusRef.current) {
            api.current?.focus();
        } else if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }
    };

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

    const NoSections = slots.noSections;

    return (
        <div
            ref={frameRef}
            className={styles.frame}
            data-libraries={several}
            // Whether there's something under the library where the column doesn't dock.
            data-choosing={!!onChoose || (choosing && !chosenEmpty)}
            onKeyDown={(event) => {
                // Ctrl+F or ⌘F opens the search, in place of the browser's find while the focus is in
                // here, as in the file manager, but for what's over the header or hides the library.
                if (
                    pressesKey(event, "f") &&
                    (event.ctrlKey || event.metaKey) &&
                    !event.shiftKey &&
                    !event.altKey &&
                    !event.defaultPrevented &&
                    // Not from an app's dialog, which portals out but whose presses still bubble here.
                    event.target instanceof Node &&
                    event.currentTarget.contains(event.target) &&
                    searchable &&
                    !librariesOpen &&
                    !chosenOverlay &&
                    !filtersPanel.covers
                ) {
                    event.preventDefault();
                    openSearch();
                } else if (
                    // An app's action, as above, a press something in here took staying with it.
                    !event.defaultPrevented &&
                    event.target instanceof Node &&
                    event.currentTarget.contains(event.target) &&
                    !librariesOpen &&
                    !chosenOverlay &&
                    !filtersPanel.covers &&
                    !typesInField(event) &&
                    runToolbarShortcut(event, actionGroups)
                ) {
                    event.preventDefault();
                }
            }}
            // A touch or pen press keeps the browser from dragging what it's on itself (`data-touch-press`).
            onPointerDownCapture={drag.onPointerDownCapture}
            // Files dropped anywhere the library doesn't take them are refused, or the browser would
            // open them in place of the page.
            onDragOver={(event) => {
                if (carriesFiles(event) && !event.defaultPrevented) {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "none";
                }
            }}
            // A drag of what's shown ends once its drop has bubbled up here, as moving it may take its
            // tile away before its dragend comes.
            onDrop={(event) => {
                if (carriesFiles(event) && !event.defaultPrevented) {
                    event.preventDefault();
                }

                drag.end();
                endLibrariesForDrag();
            }}
            // Files dragged in from outside that leave take the drawer opened for them away.
            onDragLeave={(event) => {
                if (
                    carriesFiles(event) &&
                    !(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))
                ) {
                    endLibrariesForDrag();
                }
            }}
            onDragEnd={drag.end}
        >
            <DragContext value={drag.context}>
                {several && (
                    <>
                        <Backdrop
                            open={librariesOpen}
                            className={styles.librariesBackdrop}
                            style={dragging || librariesForDrag ? PASS_THROUGH : undefined}
                            onClick={closeLibraries}
                        />
                        <LibraryList
                            ref={librariesRef}
                            groups={groups}
                            openId={section?.id}
                            open={librariesOpen}
                            onOpen={openSection}
                            onClose={closeLibraries}
                            dropTargetOf={libraryTargetOf}
                            onDragHold={holdLibrary}
                            attributes={slotProps.libraries}
                            inert={filtersPanel.covers}
                        />
                    </>
                )}
                {/* Out of reach while the filters' dialog is over the frame, as the rest of it is. */}
                <div className={styles.main} inert={filtersPanel.covers}>
                    <MediaHeader
                        section={section}
                        trail={trail}
                        onGoToLevel={goToLevel}
                        pathDropTargetAt={dragsHere ? levelTargetAt : undefined}
                        onGroupDetails={
                            opensOpenGroup && !viewed && !shownStep && !formingGroup && !selectionStep
                                ? openGroupDetails
                                : undefined
                        }
                        groupDetailsRef={groupDetailsRef}
                        several={several}
                        librariesOpen={librariesOpen}
                        librariesOpenerRef={librariesOpenerRef}
                        onOpenLibraries={() => setLibrariesOpen(true)}
                        onDragOpenLibraries={openLibrariesForDrag}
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
                        onFocusAssets={focusAssets}
                        onToggleFilters={levelFilters.form ? filtersPanel.toggle : undefined}
                        filtersOpen={filtersPanel.open}
                        filterCount={levelFilters.count}
                        filtersId={filtersPanel.id}
                        filtersButtonRef={filtersPanel.buttonRef}
                        // Nothing to switch while an asset or a step is shown in the library's place.
                        otherLayout={viewed || shownStep || formingGroup || selectionStep ? undefined : otherLayout}
                        onSwitchLayout={switchLayout}
                        onNewGroup={
                            createsGroups && !viewed && !shownStep && !selectionStep
                                ? () => (creatingGroup ? closeNewGroup() : setCreatingAt(levelKey))
                                : undefined
                        }
                        newGroupLabel={newGroupForm?.title ?? text.mediaNewGroup}
                        creatingGroup={creatingGroup}
                        newGroupRef={newGroupRef}
                        actions={actionGroups}
                        // Not from a group's details opened from inside it, where it would go in the level above.
                        onUpload={
                            takesFiles && !formingGroup && !selectionStep && !viewing?.fromInside
                                ? () => pickerRef.current?.click()
                                : undefined
                        }
                        uploadRef={uploadButtonRef}
                        onUploadFolder={
                            takesFolders && foldersPickable && !formingGroup && !selectionStep && !viewing?.fromInside
                                ? pickFolder
                                : undefined
                        }
                        attributes={slotProps.header}
                    />
                    <input
                        ref={pickerRef}
                        type="file"
                        multiple
                        hidden
                        tabIndex={-1}
                        accept={typeof section?.acceptUploads === "string" ? section.acceptUploads : undefined}
                        onChange={(event) => {
                            const files = Array.from(event.target.files ?? []);

                            // Emptied, so picking the same files again still changes it.
                            event.target.value = "";
                            askUpload({ files, folders: [] });
                        }}
                    />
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
                    <input
                        ref={replacePickerRef}
                        type="file"
                        hidden
                        tabIndex={-1}
                        accept={typeof section?.acceptUploads === "string" ? section.acceptUploads : undefined}
                        onChange={(event) => {
                            const [file] = Array.from(event.target.files ?? []);

                            // Emptied, so picking the same file again still changes it.
                            event.target.value = "";

                            if (file) {
                                askReplace(file);
                            }
                        }}
                    />
                    <input
                        ref={partPickerRef}
                        type="file"
                        hidden
                        tabIndex={-1}
                        onChange={(event) => {
                            const files = Array.from(event.target.files ?? []);

                            // Emptied, so picking the same files again still changes it.
                            event.target.value = "";
                            askPart(files);
                        }}
                    />
                    <div
                        ref={panelRef}
                        className={styles.panel}
                        onDragEnter={offerDrop}
                        onDragOver={offerDrop}
                        onDragLeave={leaveDrop}
                        onDrop={takeDrop}
                        onPaste={pasteFiles}
                    >
                        <div
                            ref={libraryRef}
                            className={styles.grid}
                            data-covered={!!viewed || !!shownStep || formingGroup || selectionStep}
                        >
                            {filtersPanel.drawn && !modalFilters && levelFilters.form && levelFilters.params && (
                                <MediaFilters
                                    // Each level's own, as each asks the library for its own form.
                                    key={`filters/${levelKey}`}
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
                                    key={`chips/${levelKey}`}
                                    chips={levelFilters.chips}
                                    onRemove={levelFilters.removeChip}
                                    onClear={levelFilters.clear}
                                    onEmptied={() => filtersPanel.buttonRef.current?.focus()}
                                />
                            )}
                            {creatingGroup && !newGroupForm && (
                                <GroupCreate
                                    // Beside the grid, so it can't have the same key, which would leave it behind.
                                    key={`new/${levelKey}`}
                                    adapter={sectionAdapter}
                                    parentId={folderId}
                                    onCancel={closeNewGroup}
                                    onCreated={groupCreated}
                                    onLeft={() => relistAll(sectionAdapter)}
                                />
                            )}
                            {section ? (
                                <MediaGrid
                                    // Each level's own, as another library's `renderAsset`, with hooks of
                                    // its own, may draw an asset of the same id, and each starts at its top.
                                    key={levelKey}
                                    ref={gridRef}
                                    entries={shownEntries}
                                    trails={search.trails}
                                    uploads={shownUploads}
                                    kind={section.kind}
                                    layout={layout}
                                    adapter={sectionAdapter}
                                    drawAsset={drawAsset}
                                    drawGroup={drawGroup}
                                    opensGroups={opensGroups}
                                    header={
                                        openGroup &&
                                        drawHeader && <GroupHeader draw={drawHeader} group={openGroup} section={section} />
                                    }
                                    label={levelName}
                                    selectedIds={selectedIds}
                                    holds={holds}
                                    works={shownWorks}
                                    groupChecks={groupPicks.checks}
                                    full={full}
                                    multiple={multiple}
                                    browsing={browsing}
                                    selecting={selecting}
                                    onLongPress={browsing ? holdAt : undefined}
                                    draggable={dragsHere}
                                    onDragStart={dragsHere ? startDrag : undefined}
                                    draggedIds={draggedIds}
                                    dropTargetOf={dragsHere ? groupTargetOf : undefined}
                                    levelDropTarget={dragsHere ? openTarget : undefined}
                                    onDelete={askDelete}
                                    onClearSelection={clearSelection}
                                    status={search.on ? search.status : (state?.status ?? "loading")}
                                    hasMedia={search.on || leveled.length > 0}
                                    busy={search.on ? search.searching : state?.status === "loading" || !!state?.checking}
                                    error={errorMessage}
                                    onRetry={search.on ? search.retry : reloadLibrary}
                                    onPress={press}
                                    onActivate={activate}
                                    onEnterGroup={enterGroupAt}
                                    onLevelUp={inGroup ? levelUp : undefined}
                                    onOpen={openAsset}
                                    onSelectAll={selectAll}
                                    section={section}
                                    group={openGroup ?? null}
                                    query={query}
                                    filters={levelFilters.filtered ? levelFilters.filters : undefined}
                                    onUpload={takesFiles ? () => pickerRef.current?.click() : undefined}
                                    slots={slots}
                                    assetSlot={slotProps.asset}
                                />
                            ) : (
                                <div role="status" className={cx(styles.noLibraries, fmClasses.state)}>
                                    {NoSections ? (
                                        <NoSections />
                                    ) : (
                                        <>
                                            <Icon name="pictures" />
                                            <Text variant="body1">{text.mediaNoLibraries}</Text>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                        {viewed && section && (
                            <MediaAsset
                                entry={viewed.entry}
                                section={section}
                                layout={layout}
                                adapter={sectionAdapter}
                                backTo={viewing?.fromInside ? viewed.entry.name : levelName}
                                choosing={choosing && (!viewedGroup || groupPicks.checks.has(viewed.entry.id))}
                                selected={selectedIds.has(viewed.entry.id)}
                                hold={viewedHold}
                                work={viewedWork}
                                previewers={sectionPreviewers}
                                definitions={viewedDefinitions}
                                propertiesCache={propertiesCache}
                                onBack={closeAsset}
                                onPrevious={
                                    viewed.step > 0 ? () => viewAt(shownAssets[viewed.step - 1]) : undefined
                                }
                                onNext={
                                    viewed.step !== -1 && viewed.step < shownAssets.length - 1
                                        ? () => viewAt(shownAssets[viewed.step + 1])
                                        : undefined
                                }
                                onToggleSelected={toggleViewed}
                                onProcess={
                                    viewedProcess
                                        ? () =>
                                              setProcessStep({
                                                  sectionId: section.id,
                                                  entry: viewed.entry,
                                                  form: viewedProcess,
                                              })
                                        : undefined
                                }
                                onEdit={
                                    viewedEdit
                                        ? () =>
                                              setEditStep({ sectionId: section.id, entry: viewed.entry, form: viewedEdit })
                                        : undefined
                                }
                                onMove={
                                    viewedMovable
                                        ? () =>
                                              setMoveStep({
                                                  sectionId: section.id,
                                                  entries: [viewed.entry],
                                                  atLibraries: !viewedGoesHere,
                                              })
                                        : undefined
                                }
                                onReplace={
                                    viewedReplaceable
                                        ? () => {
                                              replaceTarget.current = {
                                                  sectionId: section.id,
                                                  entry: viewed.entry,
                                                  among: viewedTrail,
                                              };
                                              replacePickerRef.current?.click();
                                          }
                                        : undefined
                                }
                                onUploadPart={
                                    viewedTakesParts
                                        ? (definition) => pickPart(viewed.entry, definition)
                                        : undefined
                                }
                                partUploads={viewedPartUploads}
                                onCancelUpload={uploads.queue.cancel}
                                onRetryUpload={uploads.queue.retry}
                                canRetryUpload={canRetryUpload}
                                covered={!!shownProcess || !!shownMove || !!shownEdit || !!shownStep}
                                deletable={viewedDeletable}
                                onDeleted={() => assetDeleted(viewed.entry, viewed.index)}
                                onDeleteLeft={() => relistAll(sectionAdapter)}
                                onUpdated={reloadLibrary}
                            />
                        )}
                        {shownProcess && section && (
                            <MediaProcess
                                key={shownProcess.entry.id}
                                entry={viewed?.entry ?? shownProcess.entry}
                                section={section}
                                adapter={sectionAdapter}
                                form={viewedProcess ?? shownProcess.form}
                                unavailable={!viewedProcess}
                                onCancel={() => setProcessStep(null)}
                                onSent={(taken) => processSent(shownProcess.entry, taken)}
                            />
                        )}
                        {shownEdit && section && (
                            <MediaGroup
                                key={shownEdit.entry.id}
                                group={viewed?.entry ?? shownEdit.entry}
                                parent={viewedParent}
                                parentId={viewedFolderId}
                                section={section}
                                adapter={sectionAdapter}
                                form={viewedEdit ?? shownEdit.form}
                                backLabel={text.mediaBackToAsset(isolate(shownEdit.entry.name))}
                                onCancel={() => setEditStep(null)}
                                onDone={(now) => groupEdited(viewed?.entry ?? shownEdit.entry, now)}
                                onLeft={() => {
                                    propertiesCache.forgetDetails(shownEdit.entry, sectionAdapter);
                                    relistAll(sectionAdapter);
                                }}
                            />
                        )}
                        {formingGroup && newGroupForm && section && (
                            <MediaGroup
                                key={`new/${levelKey}`}
                                group={null}
                                parent={openGroup ?? null}
                                parentId={folderId}
                                section={section}
                                adapter={sectionAdapter}
                                form={newGroupForm}
                                backLabel={text.mediaBackToLibrary(isolate(levelName))}
                                onCancel={closeNewGroup}
                                onDone={(made) => made && groupCreated(made)}
                                onLeft={() => relistAll(sectionAdapter)}
                            />
                        )}
                        {shownMove && section && (
                            <MediaMove
                                key={shownMove.levelKey ?? shownMove.entries[0]?.id}
                                entries={
                                    shownMove.levelKey === undefined
                                        ? [viewed?.entry ?? shownMove.entries[0]]
                                        : shownMove.entries
                                }
                                section={section}
                                libraries={librariesTaking(groups, section, shownMove.entries, adapter)}
                                atLibraries={shownMove.atLibraries}
                                from={shownMove.levelKey === undefined ? viewedTrail : trail}
                                sources={
                                    shownMove.levelKey === undefined
                                        ? new Set([viewedFolderId])
                                        : new Set(shownMove.entries.map(({ id }) => partOf(id).source.id))
                                }
                                movingIds={movingIds}
                                backLabel={
                                    shownMove.levelKey === undefined
                                        ? text.mediaBackToAsset(isolate((viewed?.entry ?? shownMove.entries[0]).name))
                                        : text.mediaBackToLibrary(isolate(levelName))
                                }
                                onCancel={closeMove}
                                onMove={startMove}
                            />
                        )}
                        {shownFieldsEdit && section && (
                            <MediaEditMany
                                key={shownFieldsEdit.levelKey}
                                entries={shownFieldsEdit.entries}
                                groups={shownFieldsEdit.groups}
                                adapter={sectionAdapter}
                                propertiesCache={propertiesCache}
                                backLabel={text.mediaBackToLibrary(isolate(levelName))}
                                onCancel={closeFieldsEdit}
                                onSaved={fieldsSaved}
                                onLeft={() => fieldsLeft(shownFieldsEdit.entries)}
                            />
                        )}
                        {shownStep && section && (
                            <MediaUpload
                                key={shownStep.key}
                                section={section}
                                levelName={shownStep.into.name}
                                adapter={sectionAdapter}
                                check={shownStep.check}
                                form={shownStep.form}
                                replacing={shownStep.replaces?.entry}
                                intoPart={
                                    shownStep.part && {
                                        entry: shownStep.part.entry,
                                        part: shownStep.part.part,
                                        label: shownStep.part.label,
                                        accept: shownStep.part.upload.accept,
                                    }
                                }
                                // Over an asset's view, whose button takes the focus back as it shows again.
                                onCancel={stepOver ? () => setUploadStep(null) : closeUploadStep}
                                onUpload={(values, groups) => {
                                    const { replaces, part, check, into, holder } = shownStep;

                                    if (replaces) {
                                        check.files.forEach((file) => sendReplace(replaces, file, values));
                                        setUploadStep(null);
                                    } else if (part) {
                                        check.files.forEach((file) => sendPart(part, file, values));
                                        setUploadStep(null);
                                    } else {
                                        sendUpload(section, into, holder, check.files, values, groups);
                                        closeUploadStep();
                                    }
                                }}
                            />
                        )}
                        {/* Over the bottom of the library, above the bar of what's selected, however tall
                            that is, or a step's buttons. */}
                        <div className={styles.notice}>
                            <NoticeBar
                                notice={moveNotice}
                                showLabel={showsMoved ? text.mediaShowMoved : undefined}
                                onShow={showMoved}
                                onAction={closeMoveNotice}
                                onClose={closeMoveNotice}
                                raised={
                                    !!shownStep ||
                                    formingGroup ||
                                    selectionStep ||
                                    !!shownProcess ||
                                    !!shownEdit ||
                                    !!shownMove
                                }
                                onFocusLost={focusFromNotice}
                            />
                        </div>
                        {dropping && section && <DropZone label={text.mediaDropToUpload(isolate(levelName))} />}
                        {barShown && section && shownDeleteAsk ? (
                            <AssetDelete
                                key={shownDeleteAsk.levelKey}
                                groups={shownDeleteAsk.groups}
                                adapter={sectionAdapter}
                                placement="bottom"
                                onCancel={closeDeleteAsk}
                                onDeleted={selectionDeleted}
                                onLeft={() => relistAll(sectionAdapter)}
                            />
                        ) : (
                            barShown && (
                                <SelectionBar
                                    count={shownSelected.length}
                                    onClear={clearSelection}
                                    onSelectAll={shownSelected.length < shownEntries.length ? selectAll : undefined}
                                    onEditFields={editFields}
                                    onMove={moveSelection}
                                    onDelete={askDelete}
                                    editRef={editButtonRef}
                                    moveRef={moveButtonRef}
                                    deleteRef={deleteButtonRef}
                                />
                            )
                        )}
                    </div>
                    {uploads.items.length > 0 && (
                        <div className={styles.uploads}>
                            <UploadPanel
                                items={uploads.items}
                                onCancel={uploads.queue.cancel}
                                onRetry={uploads.queue.retry}
                                canRetry={canRetryUpload}
                                onShow={showUpload}
                                canShow={canShowUpload}
                                placeOf={uploadPlaceText}
                                onCancelAll={uploads.queue.cancelAll}
                                onClear={clearUploads}
                            />
                        </div>
                    )}
                    {shownMoves.length > 0 && (
                        <div className={styles.uploads}>
                            <TransferPanel
                                items={shownMoves}
                                onCancel={transfers.queue.cancel}
                                onRetry={retryMove}
                                canRetry={canRetryMove}
                                onCancelAll={transfers.queue.cancelAll}
                                onClear={clearMoves}
                            />
                        </div>
                    )}
                    {drag.preview &&
                        createPortal(
                            <DragPreview
                                ref={drag.previewRef}
                                entry={drag.preview.entry}
                                icon={
                                    drag.preview.entry.kind === "folder" ? (
                                        <FolderTypeIcon folderName={drag.preview.entry.name} size="1.25rem" />
                                    ) : (
                                        <FileTypeIcon fileName={drag.preview.entry.name} size="1.25rem" />
                                    )
                                }
                                count={drag.preview.count}
                                touch={drag.preview.touch}
                                effect={drag.effect}
                            />,
                            document.body,
                        )}
                    {choosing && (
                        <ChooseBar
                            count={count}
                            selectedText={selectedText}
                            note={limitNote}
                            held={onChoose ? chooseHeld : undefined}
                            chosenOpen={chosenOverlay}
                            showOpener={!chosenEmpty}
                            openerRef={openerRef}
                            onOpenChosen={() => setChosenOverlay(true)}
                            onChoose={onChoose && (() => !chooseHeld && handOver(choices))}
                        />
                    )}
                </div>
            </DragContext>
            {choosing && (
                <>
                    <Backdrop open={chosenOverlay && !docked && !chosenEmpty} className={mediaLayout.chosenBackdrop} onClick={closeChosen} />
                    <div
                        ref={chosenRef}
                        className={mediaLayout.chosenColumn}
                        data-overlay={chosenOverlay}
                        data-empty={chosenEmpty}
                        inert={filtersPanel.covers}
                        onKeyDown={(event) => {
                            if (event.key === "Escape" && !docked && !event.defaultPrevented) {
                                event.preventDefault();
                                closeChosen();
                            }
                        }}
                    >
                        <ChoicesPane
                            choices={choices}
                            keyOf={identityOf}
                            adapter={adapter}
                            multiple={multiple}
                            renderDetails={renderDetails}
                            problemsOf={problemsOf}
                            holdOf={holdOfChoice}
                            held={onChoose ? chooseHeld : undefined}
                            badge={badge}
                            selectedText={selectedText}
                            note={limitNote}
                            onRemove={removeChoice}
                            onMove={moveChoice}
                            onClear={clearSelection}
                            onChoose={onChoose && (() => !chooseHeld && handOver(choices))}
                            onShowInLibrary={showInLibrary}
                            onClose={closeChosen}
                            attributes={slotProps.chosen}
                        />
                    </div>
                </>
            )}
            {filtersPanel.drawn && modalFilters && levelFilters.form && levelFilters.params && (
                <MediaFiltersDialog
                    // Each level's own, as each asks the library for its own form, and each opening's own,
                    // so it starts from what's applied.
                    key={`filters/${levelKey}/${filtersPanel.session}`}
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
                {announcement && `${announcement.message}${announcement.id % 2 === 0 ? "\u00A0" : ""}`}
            </div>
        </div>
    );
};

export default MediaFrame;
