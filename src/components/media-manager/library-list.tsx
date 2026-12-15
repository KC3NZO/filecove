import type { Ref } from "react";

import { useDropTarget } from "../../hooks/use-drop-target";
import { useLocale } from "../../hooks/use-locale";
import { KIND_ICONS } from "../../utils/media";
import TooltipIconButton from "../buttons/tooltip-icon-button";
import Icon from "../icons/icon";
import IconSlot from "../icons/icon-slot";
import ButtonBase from "../ui/button-base";
import Text from "../ui/text";
import { fmClasses } from "../../styles/classes";
import { cx } from "../../utils/cx";
import { chain } from "../../utils/slots";
import marks from "../../styles/entry.module.css";
import styles from "./library-list.module.css";

import type { DropTarget, MediaSection, MediaSectionGroup, SlotAttributes } from "../../types";

interface LibraryRowProps {
    section: MediaSection;
    current: boolean;
    onOpen: (sectionId: string) => void;
    dropTargetOf: (section: MediaSection) => DropTarget;
    onDragHold: (section: MediaSection) => void;
}

/**
 * A library in the list: a button opening it, which takes what's dragged into the library's root where
 * it may go there, marked then, and opens the library once a drag has rested on it.
 */
const LibraryRow = ({ section, current, onOpen, dropTargetOf, onDragHold }: LibraryRowProps) => {
    const target = dropTargetOf(section);
    const drop = useDropTarget({ targetsAt: () => [target], onHold: () => onDragHold(section) });

    return (
        <ButtonBase
            className={cx(styles.row, marks.drag, fmClasses.mediaLibrary)}
            aria-current={current ? "page" : undefined}
            data-drop-target={drop.dropKey === target.key}
            onClick={() => onOpen(section.id)}
            {...drop.handlers}
        >
            <IconSlot icon={section.icon ?? KIND_ICONS[section.kind]} />
            <Text variant="body2" noWrap className={styles.label}>
                {section.label}
            </Text>
        </ButtonBase>
    );
};

interface LibraryListProps {
    ref: Ref<HTMLElement>;
    groups: readonly MediaSectionGroup[];
    /** The id of the library shown. */
    openId: string | undefined;
    /** Whether the drawer is open, where the list doesn't dock. */
    open: boolean;
    onOpen: (sectionId: string) => void;
    /** Closes the drawer. */
    onClose: () => void;
    /** A library as somewhere what's dragged can go: its root. */
    dropTargetOf: (section: MediaSection) => DropTarget;
    /** A drag, of what's in a library or of files from outside, has rested on a library. */
    onDragHold: (section: MediaSection) => void;
    /** The app's attributes for the list (`slotProps.libraries`). */
    attributes?: SlotAttributes;
    /** Out of reach, while the filters' dialog is over the frame. */
    inert?: boolean;
}

/**
 * The libraries, the sections in their groups, as a list of places the library shows one of:
 * docked beside it where there's room, or a drawer over it.
 */
const LibraryList = ({
    ref,
    groups,
    openId,
    open,
    onOpen,
    onClose,
    dropTargetOf,
    onDragHold,
    attributes,
    inert,
}: LibraryListProps) => {
    const { text } = useLocale();

    return (
        <nav
            {...attributes}
            ref={ref}
            inert={inert}
            tabIndex={-1}
            aria-label={text.mediaLibraries}
            className={cx(styles.list, fmClasses.mediaLibraries, attributes?.className)}
            data-open={open}
            onKeyDown={chain(attributes?.onKeyDown, (event) => {
                if (event.key === "Escape" && open && !event.defaultPrevented) {
                    event.preventDefault();
                    onClose();
                }
            })}
        >
            <div className={styles.header}>
                <Text component="h2" noWrap className={styles.title}>
                    {text.mediaLibraries}
                </Text>
                <TooltipIconButton label={text.mediaCloseLibraries} onClick={onClose}>
                    <Icon name="close" fontSize="small" />
                </TooltipIconButton>
            </div>
            {groups.map((group) =>
                group.sections.length === 0 ? null : (
                    <section key={group.id} aria-label={group.title}>
                        {group.title && (
                            <Text variant="caption" component="h3" className={styles.groupTitle}>
                                {group.title}
                            </Text>
                        )}
                        {group.sections.map((section) => (
                            <LibraryRow
                                key={section.id}
                                section={section}
                                current={section.id === openId}
                                onOpen={onOpen}
                                dropTargetOf={dropTargetOf}
                                onDragHold={onDragHold}
                            />
                        ))}
                    </section>
                ),
            )}
        </nav>
    );
};

export default LibraryList;
