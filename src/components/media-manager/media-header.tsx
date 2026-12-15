import type { FocusEvent, KeyboardEvent, Ref, RefObject } from "react";

import { useDragHold } from "../../hooks/use-drop-target";
import { useLocale } from "../../hooks/use-locale";
import { fmClasses } from "../../styles/classes";
import { cx } from "../../utils/cx";
import headerField from "../../styles/header-field.module.css";
import { isolate } from "../../utils/bidi";
import ToolbarActions from "../buttons/toolbar-actions";
import TooltipIconButton from "../buttons/tooltip-icon-button";
import Icon from "../icons/icon";
import Button from "../ui/button";
import Text from "../ui/text";
import GroupPath from "./group-path";
import styles from "./media-header.module.css";

import type { DropTarget, FileEntry, MediaLayout, MediaSection, SlotAttributes, ToolbarGroup } from "../../types";

interface MediaHeaderProps {
    section: MediaSection | undefined;
    /** The groups gone into from the library's root, to the one open; none at its root. */
    trail: readonly FileEntry[];
    /** Goes to the level with that many groups of the trail open. */
    onGoToLevel: (depth: number) => void;
    /** Where what's dragged would go, dropped on a step of the path, while the library is dragged in. */
    pathDropTargetAt?: (depth: number) => DropTarget;
    /** Opens the details of the group open; missing at the root, and while something's in the library's place. */
    onGroupDetails: (() => void) | undefined;
    groupDetailsRef: Ref<HTMLButtonElement>;
    /** Whether there's more than one library, to choose among from a drawer where the list doesn't dock. */
    several: boolean;
    /** Whether that drawer is open. */
    librariesOpen: boolean;
    librariesOpenerRef: Ref<HTMLButtonElement>;
    onOpenLibraries: () => void;
    /** A drag has rested on that button, which opens the drawer for it. */
    onDragOpenLibraries?: () => void;
    /** Whether the search can be used, which it can't while something else is in the library's place. */
    searchable: boolean;
    /** Whether the search field is open, in place of the library's name. */
    searching: boolean;
    query: string;
    searchInputRef: RefObject<HTMLInputElement | null>;
    searchButtonRef: Ref<HTMLButtonElement>;
    onQueryChange: (query: string) => void;
    /** The search button: opens the field, or closes it when it's open. */
    onToggleSearch: () => void;
    /** Escape, or ✕ with nothing typed, which give the focus back. */
    onCloseSearch: () => void;
    /** The focus going elsewhere with nothing typed, where it stays. */
    onDismissSearch: () => void;
    /** Down or Enter in the field, on to the assets. */
    onFocusAssets: () => void;
    /** Shows or folds away the library's filters; missing where it has none, and while the search can't be used. */
    onToggleFilters?: () => void;
    /** Whether their card shows. */
    filtersOpen?: boolean;
    /** How many filters are set, shown in a badge on their button. */
    filterCount?: number;
    /** The card's id, which their button controls. */
    filtersId?: string;
    filtersButtonRef?: Ref<HTMLButtonElement>;
    /** The layout its button switches to, while the library offers another. */
    otherLayout: MediaLayout | undefined;
    onSwitchLayout: () => void;
    /** Opens or closes the field asking a new group's name; missing while none can be made here. */
    onNewGroup: (() => void) | undefined;
    /** What it's named: the library's form's title for a new group, or else the media manager's. */
    newGroupLabel: string;
    /** Whether that field, or that form, is open. */
    creatingGroup: boolean;
    newGroupRef: Ref<HTMLButtonElement>;
    /**
     * The app's actions for what's shown, bound to it; none while a step is in the library's place,
     * and none in the picker, which has nothing for managing a library.
     */
    actions?: readonly ToolbarGroup[];
    /** Picks files to upload into the level open; missing while it takes none. */
    onUpload: (() => void) | undefined;
    uploadRef: Ref<HTMLButtonElement>;
    /**
     * Picks a folder to make a group of at the level open; missing while it takes none, or the browser
     * can't pick folders.
     */
    onUploadFolder?: () => void;
    /** The app's attributes for the header (`slotProps.header`). */
    attributes?: SlotAttributes;
}

/** How many of the app's actions with icons show as buttons, where there's room for any. */
const INLINE_ACTIONS = 2;

const NO_ACTIONS: readonly ToolbarGroup[] = [];

// The picker has one library, so no button for a drag to rest on.
const NO_HOLD = () => {};

/**
 * Above the library: the button opening the libraries where they don't dock, its name, or the path
 * to the group open, each step of it going back there, or the search field in its place while
 * searching, the button opening that, the library's filters' button, while it has any, the button
 * switching its layout, while it offers another, the
 * details of the group open, New group, while one can be made here, the app's actions, and Upload, while
 * it takes files.
 */
const MediaHeader = ({
    section,
    trail,
    onGoToLevel,
    pathDropTargetAt,
    onGroupDetails,
    groupDetailsRef,
    several,
    librariesOpen,
    librariesOpenerRef,
    onOpenLibraries,
    onDragOpenLibraries = NO_HOLD,
    searchable,
    searching,
    query,
    searchInputRef,
    searchButtonRef,
    onQueryChange,
    onToggleSearch,
    onCloseSearch,
    onDismissSearch,
    onFocusAssets,
    onToggleFilters,
    filtersOpen = false,
    filterCount = 0,
    filtersId,
    filtersButtonRef,
    otherLayout,
    onSwitchLayout,
    onNewGroup,
    newGroupLabel,
    creatingGroup,
    newGroupRef,
    actions = NO_ACTIONS,
    onUpload,
    uploadRef,
    onUploadFolder,
    attributes,
}: MediaHeaderProps) => {
    const { text, formatNumber } = useLocale();
    const inGroup = trail.length > 0;
    const librariesHold = useDragHold(onDragOpenLibraries);
    // What's open: the search goes through this, and a level up goes to the one before.
    const levelName = trail.at(-1)?.name ?? section?.label ?? "";

    const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;

        if (plain && !event.nativeEvent.isComposing && (event.key === "ArrowDown" || event.key === "Enter")) {
            event.preventDefault();
            onFocusAssets();
        }
    };

    // Stopped here, so an app's dialog around the media manager doesn't close with it.
    const handleFieldKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.stopPropagation();
            onCloseSearch();
        }
    };

    // Left with nothing typed, the field gives the name back. It's checked once the focus has gone,
    // so the window losing it, which leaves it where it was, doesn't count, nor does the focus moving
    // between the field's own parts.
    const handleFieldBlur = (event: FocusEvent<HTMLDivElement>) => {
        const field = event.currentTarget;

        if (!query) {
            setTimeout(() => {
                if (field.isConnected && !searchInputRef.current?.value && !field.contains(document.activeElement)) {
                    onDismissSearch();
                }
            });
        }
    };

    return (
        <header {...attributes} className={cx(styles.header, fmClasses.mediaHeader, attributes?.className)}>
            <div className={styles.bar}>
                {several && (
                    <TooltipIconButton
                        ref={librariesOpenerRef}
                        label={text.mediaChooseLibrary}
                        className={styles.librariesButton}
                        aria-expanded={librariesOpen}
                        data-drag-over={librariesHold.over}
                        onClick={onOpenLibraries}
                        {...librariesHold.handlers}
                    >
                        <Icon name="menu" fontSize="small" />
                    </TooltipIconButton>
                )}
                <div className={styles.nameSlot}>
                    {searching && section ? (
                        <div
                            role="search"
                            className={cx(headerField.field, styles.searchField, fmClasses.searchField)}
                            onKeyDown={handleFieldKeyDown}
                            onBlur={handleFieldBlur}
                        >
                            <Icon name="search" fontSize="small" />
                            <input
                                ref={searchInputRef}
                                type="search"
                                value={query}
                                placeholder={text.searchIn(isolate(levelName))}
                                autoComplete="off"
                                spellCheck={false}
                                aria-label={text.search}
                                className={headerField.input}
                                onChange={(event) => onQueryChange(event.target.value)}
                                onKeyDown={handleInputKeyDown}
                            />
                            {/* Keeps the focus in the field as it's pressed, so it clears what's typed
                                without losing it, or closes the search with the field as the place to go
                                back from. */}
                            <TooltipIconButton
                                size="small"
                                label={query ? text.clearSearch : text.closeSearch}
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => {
                                    if (query) {
                                        onQueryChange("");
                                        searchInputRef.current?.focus();
                                    } else {
                                        onCloseSearch();
                                    }
                                }}
                            >
                                <Icon name="close" fontSize="small" />
                            </TooltipIconButton>
                        </div>
                    ) : inGroup && section ? (
                        <GroupPath
                            label={section.label}
                            trail={trail}
                            onGoToLevel={onGoToLevel}
                            dropTargetAt={pathDropTargetAt}
                        />
                    ) : (
                        <Text component="h2" noWrap className={styles.title}>
                            {section?.label}
                        </Text>
                    )}
                </div>
                {/* Keeps the focus in an open search's field as it's pressed, which closes it. */}
                {searchable && (
                    <TooltipIconButton
                        ref={searchButtonRef}
                        label={text.search}
                        aria-pressed={searching}
                        aria-keyshortcuts="Control+F Meta+F"
                        className={styles.toggleButton}
                        onMouseDown={(event) => searching && event.preventDefault()}
                        onClick={onToggleSearch}
                    >
                        <Icon name="search" fontSize="small" />
                    </TooltipIconButton>
                )}
                {/* Keeps the focus in an open search's field as it's pressed, so the field isn't taken as
                    left for nothing before the card takes it. */}
                {searchable && onToggleFilters && (
                    <TooltipIconButton
                        ref={filtersButtonRef}
                        label={filterCount > 0 ? text.mediaFiltersSet(filterCount) : text.mediaFilters}
                        aria-haspopup="dialog"
                        aria-expanded={filtersOpen}
                        aria-controls={filtersOpen ? filtersId : undefined}
                        data-active={filterCount > 0}
                        className={cx(styles.filtersButton, fmClasses.mediaFiltersButton)}
                        onMouseDown={(event) => searching && event.preventDefault()}
                        onClick={onToggleFilters}
                    >
                        <Icon name="filter" fontSize="small" />
                        {/* Keyed by the count, so it pops again as each is set or taken away. */}
                        {filterCount > 0 && (
                            <span key={filterCount} aria-hidden className={styles.badge}>
                                {formatNumber(filterCount)}
                            </span>
                        )}
                    </TooltipIconButton>
                )}
                {otherLayout && (
                    <TooltipIconButton
                        label={otherLayout === "grid" ? text.gridView : text.listView}
                        onClick={onSwitchLayout}
                    >
                        <Icon name={otherLayout === "grid" ? "gridView" : "listView"} fontSize="small" />
                    </TooltipIconButton>
                )}
                {inGroup && onGroupDetails && !searching && (
                    <TooltipIconButton
                        ref={groupDetailsRef}
                        label={text.mediaGroupDetails(isolate(levelName))}
                        onClick={onGroupDetails}
                    >
                        <Icon name="info" fontSize="small" />
                    </TooltipIconButton>
                )}
                {onNewGroup && (
                    <TooltipIconButton
                        ref={newGroupRef}
                        label={newGroupLabel}
                        aria-pressed={creatingGroup}
                        className={styles.toggleButton}
                        onClick={onNewGroup}
                    >
                        <Icon name="newFolder" fontSize="small" />
                    </TooltipIconButton>
                )}
                <ToolbarActions
                    groups={actions}
                    moreLabel={text.mediaMoreActions}
                    inline={INLINE_ACTIONS}
                    collapses
                />
                {onUploadFolder && (
                    <TooltipIconButton label={text.mediaUploadFolder} onClick={onUploadFolder}>
                        <Icon name="uploadFolder" fontSize="small" />
                    </TooltipIconButton>
                )}
                {onUpload && (
                    <Button
                        ref={uploadRef}
                        color="inherit"
                        startIcon={<Icon name="upload" fontSize="small" />}
                        className={styles.upload}
                        onClick={onUpload}
                    >
                        {text.upload}
                    </Button>
                )}
            </div>
        </header>
    );
};

export default MediaHeader;
