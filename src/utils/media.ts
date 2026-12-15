import { isolate, joinIsolated } from "./bidi";
import { acceptPatterns, acceptsFile, uploadPatterns } from "./files";
import { freeName } from "./names";
import { allows } from "./permissions";
import { hasEditor } from "./property-value";
import { importsFrom } from "./sections";

import type {
    AssetHold,
    AssetProcessing,
    AssetState,
    DroppedFiles,
    FileAdapter,
    FileEntry,
    FileUploadItem,
    FolderMaker,
    FolderRef,
    FolderSource,
    FolderUpload,
    GroupPicks,
    IconName,
    Locale,
    MediaActionContext,
    MediaActionGroup,
    MediaGroupForm,
    MediaKind,
    MediaLayout,
    MediaPickForm,
    MediaSection,
    MediaSectionGroup,
    MediaUploadCheck,
    PropertyDefinition,
    PropertyDefinitionGroup,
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
 * Whether a library takes these entries, listed in `source`, moved into it, `adapter` serving the
 * libraries with none of their own: one of the same kind served by the same adapter object, which moves
 * them itself, whose `importFrom` takes them from there, and that isn't rooted at a group among them,
 * which would go inside itself. Neither may be `readOnly`, as nothing is moved into such a library or
 * out of it. Its own entries it takes by the same rule, which then asks only that it isn't `readOnly`.
 * What the entries' and the levels' own permissions say is asked apart. A library rooted deeper inside a
 * group among them can't be told from here, as ids are never parsed, so the backend refuses that.
 */
export const takesFrom = (
    target: MediaSection,
    source: MediaSection,
    entries: readonly FileEntry[],
    adapter: FileAdapter,
) =>
    target.kind === source.kind &&
    (target.adapter ?? adapter) === (source.adapter ?? adapter) &&
    !target.readOnly &&
    !source.readOnly &&
    importsFrom(target, source) &&
    !entries.some(({ id }) => id === target.rootId);

/**
 * Whether a library says outright that it holds no new groups (`createGroups: false`) with a group among
 * these entries, so no level of it takes them. One saying so by the level is asked of each (`groupRule`).
 */
export const holdsNoneOf = ({ createGroups }: MediaSection, entries: readonly FileEntry[]) =>
    createGroups === false && entries.some(({ kind }) => kind === "folder");

/**
 * The libraries these entries, listed in `source`, can go through, in their groups as the app gives
 * them: those taking them (`takesFrom`), with `source` itself, as they may go elsewhere in it too. None
 * at all when no other library takes them. One with no level that would (`holdsNoneOf`) is left out.
 */
export const librariesTaking = (
    groups: readonly MediaSectionGroup[],
    source: MediaSection,
    entries: readonly FileEntry[],
    adapter: FileAdapter,
): MediaSectionGroup[] => {
    const taking = (library: MediaSection) =>
        library.id !== source.id &&
        !holdsNoneOf(library, entries) &&
        takesFrom(library, source, entries, adapter);

    return groups.some(({ sections }) => sections.some(taking))
        ? groups
              .map((group) => ({
                  ...group,
                  sections: group.sections.filter((library) => library.id === source.id || taking(library)),
              }))
              .filter(({ sections }) => sections.length > 0)
        : [];
};

/**
 * The form a group made at a level of a library is asked by: the library's own, where its adapter takes
 * what it holds (`createGroup`), or else none, a name alone going to `createFolder`.
 */
export const newGroupFormOf = (section: MediaSection, adapter: FileAdapter, parent: FileEntry | null) =>
    section.groupForm && adapter.createGroup ? section.groupForm({ group: null, parent }) : null;

/**
 * How folders uploaded into a level of a library make its groups, by the rules New group goes by: where
 * the library says a group can be (`createGroups`), by its group form's `fromFolder` through the
 * adapter's `createGroup` where a form makes them, or else named as the folder through `createFolder`.
 * A folder where neither can fails, with what's in it, saying no group can be made in the group it goes
 * in (`refused`, handed its name, or the library's label at its root, isolated). The folder uploaded
 * goes in the level open, which the queue gives as `parent`, as it does the group just made of the
 * folder around each one inside it.
 */
export const groupMaker =
    (section: MediaSection, adapter: FileAdapter, refused: (place: string) => string): FolderMaker =>
    async (parentId, name, parent, options) => {
        const holder = parent ?? null;
        const refusal = () => new Error(refused(isolate(holder?.name ?? section.label)));

        if (section.readOnly || !groupRule(section, holder)) {
            throw refusal();
        }

        const form = newGroupFormOf(section, adapter, holder);

        if (form) {
            const values = form.fromFolder?.({ name });

            if (!values || !adapter.createGroup) {
                throw refusal();
            }

            return adapter.createGroup(parentId, values, options);
        }

        if (!adapter.createFolder) {
            throw refusal();
        }

        return adapter.createFolder(parentId, name, options);
    };

/**
 * How folders given to a level of a library go, where they can be made its groups: what the level lists
 * there (`listed`, its whole listing), the form a group made there is asked by, and how a folder kept
 * beside an asset of its name is named.
 */
export interface FolderGroups {
    listed: readonly FileEntry[];
    form: MediaGroupForm | null;
    keptBothName: (name: string, number: number) => string;
}

/**
 * Sorts what was picked, dropped or pasted into a level of a library before anything is sent: files of
 * types it doesn't take (`acceptUploads`), and names its backend's own rules refuse (`checkName`, asked
 * with that level as the folder) are left out. Folders are made groups where `groups` says they can be,
 * merged into a group of their name there that can be written to, else made under that name, or a free
 * one beside anything else of it (`freeName`), a library holding no two of a name it can tell apart;
 * those the level's group form won't make (`fromFolder` answering `null`, or missing) are left out, as
 * all are without `groups`, what a group is, and so what one given would make, being the library's.
 */
export const checkMediaUpload = (
    section: MediaSection,
    adapter: FileAdapter,
    { files, folders }: DroppedFiles,
    parentId: string,
    groups?: FolderGroups,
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
    const refused = files.filter((file) => !acceptsFile(patterns, file));

    if (!groups) {
        return { files: sent, refused, folders, groups: [], misnamed };
    }

    const leftOut: FolderSource[] = [];
    const made: FolderUpload[] = [];
    const byName = new Map(groups.listed.map((entry) => [entry.name, entry]));
    const taken = new Set([...byName.keys(), ...files.map((file) => file.name), ...folders.map(({ name }) => name)]);

    folders.forEach((source) => {
        const there = byName.get(source.name);

        if (there?.kind === "folder" && allows("write", there.permissions)) {
            made.push({ source, name: source.name, mergeInto: there.id, merged: there });

            return;
        }

        const reason = adapter.checkName?.(source.name, { kind: "folder", parentId });

        if (reason) {
            misnamed.push({ name: source.name, reason });
        } else if (groups.form && !groups.form.fromFolder?.({ name: source.name })) {
            leftOut.push(source);
        } else {
            const name = there ? freeName(source.name, taken, groups) : source.name;

            taken.add(name);
            made.push({ source, name });
        }
    });

    return { files: sent, refused, folders: leftOut, groups: made, misnamed };
};

/**
 * Sorts a file picked to take an asset's place before it's sent, as an upload's are: one of a type its
 * library doesn't take (`acceptUploads`) is left out. Its name isn't checked, as the asset keeps its
 * own, or takes the new file's, as its backend decides.
 */
export const checkReplacement = (section: MediaSection, file: File): MediaUploadCheck => {
    const taken = acceptsFile(uploadPatterns(section), file);

    return { files: taken ? [file] : [], refused: taken ? [] : [file], folders: [], groups: [], misnamed: [] };
};

/**
 * Sorts files picked to go into a part of an asset (`PropertyUpload`), as an upload's are: those of a
 * type the part doesn't take (`accept`) are left out. Their names aren't checked, as a part isn't
 * listed in a level, and what it's called there is its backend's.
 */
export const checkPartUpload = (accept: string | undefined, files: readonly File[]): MediaUploadCheck => {
    const patterns = acceptPatterns(accept);
    const taken = files.filter((file) => acceptsFile(patterns, file));

    return {
        files: taken,
        refused: files.filter((file) => !taken.includes(file)),
        folders: [],
        groups: [],
        misnamed: [],
    };
};

/**
 * What uploads are doing to what an adapter's libraries list, by id, with the line and the bar their
 * tiles and views show, as the backend's work on an asset usable meanwhile shows: the assets whose files
 * are being put in place of (`FileAdapter.replace`), which stay as they were until the new file is in,
 * and those files are being uploaded into a part of (`FileAdapter.uploadPart`), waiting or being sent,
 * with how far along once the adapter says; and the groups folders uploaded made or went into, being
 * filled, with how many of their files are in. A file put in an asset's place wins over its parts, as
 * the asset changes most by it.
 */
export const uploadWorksOf = (
    items: readonly UploadItem[],
    adapter: FileAdapter,
    { text, formatPercent }: Pick<Locale, "text" | "formatPercent">,
): ReadonlyMap<string, AssetHold> => {
    const working = new Map<string, AssetHold>();

    items.forEach((item) => {
        const active = item.adapter === adapter && (item.status === "queued" || item.status === "uploading");

        if (active && item.kind === "folder" && item.entryId !== undefined) {
            working.set(item.entryId, {
                status: "processing",
                progress: item.progress,
                text:
                    item.files === undefined
                        ? text.mediaUploading
                        : joinIsolated([text.mediaUploading, text.uploadFolderProgress(item.done, item.files)]),
            });
        }

        if (active && item.kind === "file" && item.partOf && !working.has(item.partOf.entry.id)) {
            const { progress } = item;
            const line = text.mediaUploadingPart(item.partOf.label);

            working.set(item.partOf.entry.id, {
                status: "processing",
                progress,
                text: progress === undefined ? line : joinIsolated([line, formatPercent(progress)]),
            });
        }

        if (active && item.kind === "file" && item.replaces) {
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
 * An entry standing in for several being changed together, in Edit fields…, for the definitions'
 * functions, which take one: the first one's name and kind, their type when they share one, and no id,
 * as `uploadStandIn` has for files, so nothing takes it for one of them.
 */
export const manyStandIn = (entries: readonly FileEntry[]): FileEntry => {
    const [first] = entries;

    return {
        id: "",
        name: first?.name ?? "",
        kind: first?.kind ?? "file",
        mimeType: entries.every(({ mimeType }) => mimeType === first?.mimeType) ? first?.mimeType : undefined,
    };
};

/**
 * Whether Edit fields… offers a property for several at once: one that can be changed, with an editor
 * unless it says otherwise (`editMany`), or drawn by `render` alone where it says so.
 */
export const editsMany = (definition: PropertyDefinition) =>
    !!definition.editable &&
    (definition.editMany === true || (definition.editMany !== false && hasEditor(definition)));

/**
 * The fields Edit fields… offers for several entries, each with definitions of its own, as an album's
 * differ from a track's: those of the first one's that it offers and every other one's offer too, by
 * `field`, in the first one's groups and order, groups left with none dropped. None where any has no
 * definitions.
 */
export const fieldsForMany = (
    entries: readonly FileEntry[],
    definitionsOf: (entry: FileEntry) => readonly PropertyDefinitionGroup[] | undefined,
): PropertyDefinitionGroup[] => {
    const [first, ...rest] = entries;
    const firstGroups = first && definitionsOf(first);

    if (!firstGroups) {
        return [];
    }

    // The fields each of the rest offers, its definitions asked once a kind of entry, as most share them.
    const asked = new Map<readonly PropertyDefinitionGroup[] | undefined, ReadonlySet<string>>();
    const offered = (groups: readonly PropertyDefinitionGroup[] | undefined) => {
        let fields = asked.get(groups);

        if (!fields) {
            fields = new Set(
                (groups ?? []).flatMap(({ properties }) => properties.filter(editsMany).map(({ field }) => field)),
            );
            asked.set(groups, fields);
        }

        return fields;
    };
    const others = rest.map((entry) => offered(definitionsOf(entry)));

    return firstGroups
        .map((group) => ({
            ...group,
            properties: group.properties.filter(
                (definition) => editsMany(definition) && others.every((fields) => fields.has(definition.field)),
            ),
        }))
        .filter(({ properties }) => properties.length > 0);
};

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
 * Where a move goes, written out: the group, or the library's label at its root, and for a group of
 * another library than the one left (`from`), that library before it, as the group's name alone would
 * read as one of the library open.
 */
export const movePlaceName = (group: FileEntry | undefined, library: MediaSection, from: MediaSection) =>
    !group ? library.label : library.id === from.id ? group.name : joinIsolated([library.label, group.name], " › ");

/**
 * The way to a level after groups were moved or saved under another id (`nowOf`, by the ids they had,
 * each with what it is now when that's known): with the one on it as it is now, under the groups it went
 * into (`to`), or where it was without. Undefined when none is on it, and null when what it leads to isn't
 * known, as below a group with another id the ids may be others too. With `same`, its last group has to
 * keep the id it had, as what's listed there goes by it.
 */
export const trailAfter = (
    trail: readonly FileEntry[],
    nowOf: ReadonlyMap<string, FileEntry | undefined>,
    to: readonly FileEntry[] | undefined,
    same = false,
): readonly FileEntry[] | null | undefined => {
    const depth = trail.findIndex(({ id }) => nowOf.has(id));

    if (depth === -1) {
        return undefined;
    }

    const now = nowOf.get(trail[depth].id);

    return !now || (now.id !== trail[depth].id && (same || depth < trail.length - 1))
        ? null
        : [...(to ?? trail.slice(0, depth)), now, ...trail.slice(depth + 1)];
};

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
