import { joinIsolated } from "./bidi";
import { acceptsFile, uploadPatterns } from "./files";

import type {
    AssetHold,
    AssetProcessing,
    AssetState,
    DroppedFiles,
    FileAdapter,
    FileEntry,
    FileUploadItem,
    FolderRef,
    GroupPicks,
    IconName,
    Locale,
    MediaActionContext,
    MediaActionGroup,
    MediaKind,
    MediaLayout,
    MediaPickForm,
    MediaSection,
    MediaUploadCheck,
    RefusedName,
    ToolbarGroup,
    UploadItem,
    UploadPlace,
} from "../types";

/**
 * The app's actions that apply as the media manager's header shows them, still grouped, with groups
 * left empty dropped, each bound to what it's told.
 */
export const mediaToolbarGroups = (groups: readonly MediaActionGroup[], context: MediaActionContext): ToolbarGroup[] =>
    groups
        .map((group) => ({
            id: group.id,
            actions: group.actions
                .filter((action) => action.visible?.(context) ?? true)
                .map((action) => ({
                    id: action.id,
                    label: action.label,
                    icon: action.icon,
                    shortcut: action.shortcut,
                    disabled: !!action.disabled?.(context),
                    destructive: !!action.destructive,
                    run: () => action.onSelect(context),
                })),
        }))
        .filter((group) => group.actions.length > 0);

/** No group can be selected. */
export const NO_GROUP_PICKS: GroupPicks = { checks: new Set(), refusals: new Map() };

/** The icon of a library of each kind, where its section brings none, and of its empty state. */
export const KIND_ICONS: Record<MediaKind, IconName> = {
    image: "pictures",
    video: "videos",
    audio: "music",
    document: "documents",
};

/** The newest first, as media libraries show them, then by name. */
export const byDate = (compareNames: (a: string, b: string) => number) => (a: FileEntry, b: FileEntry) =>
    (b.modifiedAt?.getTime() ?? 0) - (a.modifiedAt?.getTime() ?? 0) || compareNames(a.name, b.name);

/** The layouts a library offers, the first as it starts: its own, or its kind's only one. */
export const layoutsOf = (section: MediaSection): readonly MediaLayout[] =>
    section.layouts?.length ? section.layouts : [section.kind === "audio" ? "list" : "grid"];

/**
 * What's asked of a pick: its library's own form when it has one, even if that asks nothing, or else
 * the component's.
 */
export const pickFormOf = (
    asset: FileEntry,
    section: MediaSection,
    pickForm: ((asset: FileEntry, section: MediaSection) => MediaPickForm | null) | undefined,
): MediaPickForm | null | undefined => (section.pickForm ? section.pickForm(asset) : pickForm?.(asset, section));

/** What a library says of groups going into a level, the group open or `null` at its root; nothing unsaid. */
export const groupRule = (section: MediaSection, parent: FileEntry | null) =>
    typeof section.createGroups === "function" ? section.createGroups(parent) : section.createGroups;

/**
 * Sorts what was picked, dropped or pasted into a level of a library before anything is sent: files of
 * types it doesn't take (`acceptUploads`), folders, as what a group is, and so what one given would make,
 * is the backend's, and names its backend's own rules refuse (`checkName`, asked with that level as the
 * folder) are left out.
 */
export const checkMediaUpload = (
    section: MediaSection,
    adapter: FileAdapter,
    { files, folders }: DroppedFiles,
    parentId: string,
): MediaUploadCheck => {
    const patterns = uploadPatterns(section);
    const misnamed: RefusedName[] = [];
    const sent = files.filter((file) => {
        if (!acceptsFile(patterns, file)) {
            return false;
        }

        const reason = adapter.checkName?.(file.name, { kind: "file", parentId });

        if (reason) {
            misnamed.push({ name: file.name, reason });
        }

        return !reason;
    });

    return { files: sent, refused: files.filter((file) => !acceptsFile(patterns, file)), folders, misnamed };
};

/**
 * Sorts a file picked to take an asset's place before it's sent, as an upload's are: one of a type its
 * library doesn't take (`acceptUploads`) is left out. Its name isn't checked, as the asset keeps its
 * own, or takes the new file's, as its backend decides.
 */
export const checkReplacement = (section: MediaSection, file: File): MediaUploadCheck => {
    const taken = acceptsFile(uploadPatterns(section), file);

    return { files: taken ? [file] : [], refused: taken ? [] : [file], folders: [], misnamed: [] };
};

/**
 * The assets an adapter's files are being put in place of (`FileAdapter.replace`), by their ids, with
 * the line and the bar their tiles and views show, as the backend's work on an asset usable meanwhile
 * shows, since the asset stays as it was until the new file is in: waiting or being sent, with how
 * far along once the adapter says.
 */
export const replacementsOf = (
    items: readonly UploadItem[],
    adapter: FileAdapter,
    { text, formatPercent }: Pick<Locale, "text" | "formatPercent">,
): ReadonlyMap<string, AssetHold> => {
    const working = new Map<string, AssetHold>();

    items.forEach((item) => {
        if (
            item.kind === "file" &&
            item.replaces &&
            item.adapter === adapter &&
            (item.status === "queued" || item.status === "uploading")
        ) {
            const { progress } = item;

            working.set(item.replaces.id, {
                status: "processing",
                progress,
                text:
                    progress === undefined
                        ? text.mediaReplacing
                        : joinIsolated([text.mediaReplacing, formatPercent(progress)]),
            });
        }
    });

    return working;
};

/**
 * What fields in an upload form are handed as their entry, which a definition's functions take, as
 * nothing is uploaded yet: the first file's name and type, the files' size together, and no id.
 */
export const uploadStandIn = (files: readonly File[]): FileEntry => ({
    id: "",
    name: files[0]?.name ?? "",
    kind: "file",
    size: files.reduce((total, file) => total + file.size, 0),
    mimeType: files[0]?.type || undefined,
});

/**
 * The groups of a search's trail as entries, for the ways through a library, which walked ones are.
 * All that's known of them is what the adapter's trail gave, so one giving whole entries is drawn as
 * one walked to is, by `groupHeader` for one.
 */
export const groupsOfTrail = (refs: readonly FolderRef[]): FileEntry[] =>
    refs.map((ref) => ({ kind: "folder", ...ref }));

/**
 * Where a file uploaded into a library's level is, when its adapter said more than its entry: the
 * groups holding it, read from below the library's root wherever that is in the trail it gave, or the
 * level's own (`levelTrail`) when it gave none. Nothing when it said no more, or only that the file
 * is where it went, as the level's listing will have it.
 */
export const uploadPlaceOf = (
    { entry, existing = false, trail }: FileUploadItem,
    rootId: string,
    folderId: string,
    levelTrail: readonly FileEntry[],
): UploadPlace | undefined => {
    if (!entry || (!existing && !trail)) {
        return undefined;
    }

    const root = trail ? trail.findIndex(({ id }) => id === rootId) : -1;
    const among = trail ? groupsOfTrail(root === -1 ? trail : trail.slice(root + 1)) : levelTrail;
    const elsewhere = (among.at(-1)?.id ?? rootId) !== folderId;

    return existing || elsewhere ? { entry, among, existing, elsewhere } : undefined;
};

/** Where an upload is, written out: the groups holding it, or the library's label at its root. */
export const uploadPlaceName = (among: readonly FileEntry[], library: MediaSection) =>
    among.length > 0
        ? joinIsolated(
              among.map(({ name }) => name),
              " / ",
          )
        : library.label;

/**
 * An asset as the backend's latest word on its processing has it, where its listing said it was
 * being processed: with how it stands now, or once it's done, as the backend handed it over, or
 * else as listed without it. What's listed without it is usable, whatever was said before.
 */
export const withState = (entry: FileEntry, state: AssetState | undefined): FileEntry => {
    if (!entry.processing || !state) {
        return entry;
    }

    if (state.status === "ready") {
        return state.entry ?? { ...entry, processing: undefined };
    }

    return { ...entry, processing: state };
};

// The line and the bar of the backend's work on an asset: what it's doing and how far along, or that
// it failed.
const standing = (
    processing: AssetProcessing,
    { text, formatPercent }: Pick<Locale, "text" | "formatPercent">,
): AssetHold => {
    if (processing.status === "failed") {
        return { status: "failed", text: text.mediaProcessingFailed, detail: processing.message || undefined };
    }

    const step = processing.label || text.mediaProcessing;
    const { progress } = processing;

    return {
        status: "processing",
        progress,
        text: progress === undefined ? step : joinIsolated([step, formatPercent(progress)]),
    };
};

/**
 * Why an asset can't be chosen now, in one line, or nothing when it can: its backend's work on it,
 * with what it's doing and how far along, or failed, unless it's usable all the same; or its library
 * refusing it, with why.
 */
export const holdOf = (
    entry: FileEntry,
    section: MediaSection,
    locale: Pick<Locale, "text" | "formatPercent">,
): AssetHold | undefined => {
    const { processing } = entry;

    if (processing && !processing.usable) {
        return standing(processing, locale);
    }

    const allowed = section.selectable?.(entry) ?? true;

    return allowed === true
        ? undefined
        : { status: "refused", text: typeof allowed === "string" && allowed ? allowed : locale.text.mediaUnavailable };
};

/**
 * Which of the groups shown can be selected, where the app takes groups (`selectGroups`), by what its
 * library's `selectable` and the app's rule answer: `checks`, those with a check of their own, those
 * selected already among them, as they can be taken out. A group is still gone into when it can't be, so
 * a plain `false` only leaves the check off, as a series may not be one to pick while its seasons are, and
 * nothing fades it; `refusals` says why where the answer does.
 */
export const groupPicksOf = (
    groups: readonly FileEntry[],
    section: MediaSection,
    selectedIds: ReadonlySet<string>,
    rule: ((group: FileEntry) => boolean | string) | undefined,
): GroupPicks => {
    const checks = new Set<string>();
    const refusals = new Map<string, AssetHold>();

    groups.forEach((group) => {
        if (selectedIds.has(group.id)) {
            checks.add(group.id);

            return;
        }

        const own = section.selectable?.(group) ?? true;
        const allowed = own === true ? (rule?.(group) ?? true) : own;

        if (allowed === true) {
            checks.add(group.id);
        } else if (allowed) {
            refusals.set(group.id, { status: "refused", text: allowed });
        }
    });

    return { checks, refusals };
};

/**
 * The backend's work on an asset that can be used all the same, in the same line and bar, or nothing
 * when there's none: it shows, but holds nothing back.
 */
/**
 * What holds Choose back, said beside it: those to take out first, then those to fill in, by why when
 * there's one, else those still processed. Nothing with none held.
 */
export const chooseHeldBy = (held: readonly AssetHold[], text: Locale["text"]) => {
    if (held.length === 0) {
        return undefined;
    }

    const waiting = held.filter(({ status }) => status === "processing").length;
    const unfilled = held.filter(({ status }) => status === "unfilled");
    const refused = held.length - waiting - unfilled.length;

    if (refused > 0) {
        return text.mediaChoicesUnavailable(refused);
    }

    if (unfilled.length > 0) {
        return unfilled.length === 1 ? unfilled[0].text : text.mediaChoicesUnfilled(unfilled.length);
    }

    return text.mediaChoicesProcessing(waiting);
};

export const workOf = (entry: FileEntry, locale: Pick<Locale, "text" | "formatPercent">) =>
    entry.processing?.usable ? standing(entry.processing, locale) : undefined;
