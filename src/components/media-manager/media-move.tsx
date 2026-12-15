import { useEffect, useId, useMemo, useRef, useState } from "react";

import { useFolder } from "../../hooks/use-folder";
import { useLocale } from "../../hooks/use-locale";
import { isolate } from "../../utils/bidi";
import { isHidden } from "../../utils/hidden";
import { groupRule, KIND_ICONS } from "../../utils/media";
import { allows } from "../../utils/permissions";
import Icon from "../icons/icon";
import IconSlot from "../icons/icon-slot";
import Button from "../ui/button";
import ButtonBase from "../ui/button-base";
import CircularProgress from "../ui/circular-progress";
import Text from "../ui/text";
import GroupPath from "./group-path";
import styles from "./media-move.module.css";
import MediaStep, { StepSend } from "./media-step";

import type { FileEntry, MediaSection, MediaSectionGroup } from "../../types";

interface MediaMoveProps {
    /** What's being moved: the asset or group shown, or what's selected. */
    entries: readonly FileEntry[];
    /** The library they're in. */
    section: MediaSection;
    /**
     * The libraries they can go through, that one among them, in their groups (`librariesTaking`): the
     * level above the library. None when no other library takes them, and there's no such level then.
     */
    libraries: readonly MediaSectionGroup[];
    /** Whether it opens at that level, as their library has nowhere else for them to go. */
    atLibraries: boolean;
    /** The groups the way through starts from, from the library's root: where the one shown is, or the level open. */
    from: readonly FileEntry[];
    /**
     * The levels they're in now, by their ids, the library's root by its own, so Move here is held back
     * where every one of them is already; a search may have found them in several. Another library
     * listing one of them has it under the same id, as one adapter serves them all.
     */
    sources: ReadonlySet<string>;
    /** Those on their way somewhere already, which can't be gone into. */
    movingIds: ReadonlySet<string>;
    /** What going back from it is named: back to the asset shown, or to the library. */
    backLabel: string;
    onCancel: () => void;
    /** Moves them into the level of a library (`into`) with these groups open. */
    onMove: (into: MediaSection, to: readonly FileEntry[]) => void;
}

/** The library looked through, by its id, and the groups open in it. */
interface MovePosition {
    sectionId: string;
    trail: readonly FileEntry[];
}

const NO_TRAIL: readonly FileEntry[] = [];

/**
 * Where an asset or group goes, or several, a step in the library's place: a level at a time through its
 * library's groups, as they're only ever listed so, from where they are now, a group being moved never
 * offered, so nothing goes inside itself. Above the library's root are the libraries that take them,
 * when another does, each gone through the same way. Move here is held back there, and where they all
 * are already, where the listing or the group says nothing can be written, and with a group among them,
 * where `createGroups` says none can be, each asked of the library looked through. The backend has the
 * final say.
 */
const MediaMove = ({
    entries,
    section,
    libraries,
    atLibraries,
    from,
    sources,
    movingIds,
    backLabel,
    onCancel,
    onMove,
}: MediaMoveProps) => {
    const { text, compareNames } = useLocale();
    const noteId = useId();
    // Null at the list of libraries.
    const [place, setPlace] = useState<MovePosition | null>(
        atLibraries ? null : { sectionId: section.id, trail: from },
    );
    const others = libraries.length > 0;
    const placed =
        place &&
        (place.sectionId === section.id
            ? section
            : libraries.flatMap(({ sections }) => sections).find(({ id }) => id === place.sectionId));
    // One that takes them no more, as the app may change its libraries meanwhile, is left for the list
    // of them, which without any other is left for their own.
    const library = placed || (others ? undefined : section);
    const trail = placed && place ? place.trail : NO_TRAIL;
    const parent = trail.at(-1);
    const here = parent?.id ?? (library ?? section).rootId;
    const folder = useFolder(library ?? section, here, !!library, true);
    const state = library && folder.state;
    const levelRef = useRef<HTMLDivElement>(null);
    // By its library too, as two may be rooted at the same folder.
    const shown = library ? `${library.id}/${here}` : "";
    const shownRef = useRef(shown);

    const movedIds = useMemo(() => new Set(entries.map(({ id }) => id)), [entries]);
    const groups = useMemo(
        () =>
            (state?.entries ?? [])
                .filter(
                    (each) =>
                        each.kind === "folder" && !isHidden(each) && !movedIds.has(each.id) && !movingIds.has(each.id),
                )
                .sort((a, b) => compareNames(a.name, b.name)),
        [state?.entries, movedIds, movingIds, compareNames],
    );

    // The rows it was gone in by have gone, so the level takes the focus, read out by where it is.
    useEffect(() => {
        if (shownRef.current !== shown) {
            shownRef.current = shown;
            levelRef.current?.focus();
        }
    }, [shown]);

    const refusal = !library
        ? text.mediaMoveChooseLibrary
        : sources.size === 1 && sources.has(here)
          ? entries.length === 1
              ? text.mediaMoveAlreadyHere
              : text.mediaMoveAllHere
          : entries.some((entry) => entry.kind === "folder") && !(groupRule(library, parent ?? null) ?? true)
            ? text.mediaMoveNoGroupsHere
            : state && !allows("write", state.permissions, parent?.permissions)
              ? text.mediaMoveRefusedHere
              : undefined;

    return (
        <MediaStep
            title={text.moveTitle(entries.length, entries.length > 0 ? isolate(entries[0].name) : "")}
            backLabel={backLabel}
            onBack={onCancel}
            note={refusal}
            noteId={noteId}
            footer={
                <>
                    <Button color="inherit" onClick={onCancel}>
                        {text.cancel}
                    </Button>
                    <StepSend
                        held={!!refusal || state?.status !== "ready"}
                        describedBy={refusal ? noteId : undefined}
                        onClick={() => library && onMove(library, trail)}
                    >
                        {text.mediaMoveHere}
                    </StepSend>
                </>
            }
        >
            <div className={styles.pathRow}>
                <GroupPath
                    label={library?.label ?? text.mediaLibraries}
                    trail={trail}
                    above={
                        library && others
                            ? { label: text.mediaLibraries, onOpen: () => setPlace(null) }
                            : undefined
                    }
                    heading={false}
                    onGoToLevel={(depth) =>
                        library && setPlace({ sectionId: library.id, trail: trail.slice(0, depth) })
                    }
                />
            </div>
            <div
                ref={levelRef}
                role="group"
                tabIndex={-1}
                aria-label={library ? text.mediaInGroup(isolate(parent?.name ?? library.label)) : text.mediaLibraries}
                aria-busy={state?.status === "loading"}
                className={styles.level}
            >
                {!library ? (
                    libraries.map((group) => (
                        <section key={group.id} aria-label={group.title}>
                            {group.title && (
                                <Text variant="caption" component="h3" className={styles.groupTitle}>
                                    {group.title}
                                </Text>
                            )}
                            <ul className={styles.list}>
                                {group.sections.map((each) => (
                                    <li key={each.id}>
                                        <ButtonBase
                                            className={styles.row}
                                            onClick={() => setPlace({ sectionId: each.id, trail: NO_TRAIL })}
                                        >
                                            <span className={styles.libraryIcon}>
                                                <IconSlot icon={each.icon ?? KIND_ICONS[each.kind]} />
                                            </span>
                                            <Text noWrap className={styles.rowName}>
                                                <bdi>{each.label}</bdi>
                                            </Text>
                                            <Icon name="chevronRight" fontSize="small" className={styles.rowIcon} />
                                        </ButtonBase>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))
                ) : state?.status === "error" ? (
                    <div role="alert" className={styles.state}>
                        <bdi>
                            {state.error instanceof Error && state.error.message
                                ? state.error.message
                                : parent
                                  ? text.mediaGroupLoadFailed
                                  : text.mediaLoadFailed}
                        </bdi>
                        <Button size="small" onClick={() => folder.reload()}>
                            {text.tryAgain}
                        </Button>
                    </div>
                ) : groups.length > 0 ? (
                    <ul className={styles.list}>
                        {groups.map((group) => (
                            <li key={group.id}>
                                <ButtonBase
                                    className={styles.row}
                                    onClick={() => setPlace({ sectionId: library.id, trail: [...trail, group] })}
                                >
                                    <Icon name="folder" fontSize="small" className={styles.rowIcon} />
                                    <Text noWrap className={styles.rowName}>
                                        <bdi>{group.name}</bdi>
                                    </Text>
                                    <Icon name="chevronRight" fontSize="small" className={styles.rowIcon} />
                                </ButtonBase>
                            </li>
                        ))}
                    </ul>
                ) : state?.status === "ready" ? (
                    <Text className={styles.state}>{text.mediaMoveNoGroups}</Text>
                ) : (
                    <div className={styles.state}>
                        <CircularProgress size={28} aria-label={text.loading} />
                    </div>
                )}
            </div>
        </MediaStep>
    );
};

export default MediaMove;
