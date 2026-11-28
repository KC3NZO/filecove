import type { Ref } from "react";

import { useLocale } from "../../hooks/use-locale";
import { fmClasses } from "../../styles/classes";
import { cx } from "../../utils/cx";
import TooltipIconButton from "../buttons/tooltip-icon-button";
import Icon from "../icons/icon";
import Text from "../ui/text";
import styles from "./selection-bar.module.css";

interface SelectionBarProps {
    /** How many of those shown are selected. */
    count: number;
    onClear: () => void;
    /** Selects everything shown; missing once it is. */
    onSelectAll: (() => void) | undefined;
    /** Opens Edit fields for them; missing while they share no field that can be changed. */
    onEditFields: (() => void) | undefined;
    /** Asks where they go; missing while they can't all be moved. */
    onMove: (() => void) | undefined;
    /** Asks before deleting them; missing while they can't all be deleted. */
    onDelete: (() => void) | undefined;
    /** The buttons the focus goes back to as what they opened closes. */
    editRef: Ref<HTMLButtonElement>;
    moveRef: Ref<HTMLButtonElement>;
    deleteRef: Ref<HTMLButtonElement>;
}

/**
 * At the library's foot while the media manager is browsing and something shown is selected, as a web
 * drive's selection toolbar is: Clear selection, how many, Select all, Edit fields…, Move to… and
 * Delete, each as it can be done. Not while it takes picks, whose selected column and choose bar are what's selected for.
 */
const SelectionBar = ({
    count,
    onClear,
    onSelectAll,
    onEditFields,
    onMove,
    onDelete,
    editRef,
    moveRef,
    deleteRef,
}: SelectionBarProps) => {
    const { text } = useLocale();

    return (
        <div role="group" aria-label={text.selectionActions} className={cx(styles.bar, fmClasses.mediaSelectionBar)}>
            <TooltipIconButton label={text.mediaClearSelection} onClick={onClear}>
                <Icon name="close" fontSize="small" />
            </TooltipIconButton>
            <Text role="status" variant="body2" noWrap className={styles.count}>
                {text.mediaSelected(count)}
            </Text>
            {onSelectAll && (
                <TooltipIconButton label={text.selectAll} aria-keyshortcuts="Control+A Meta+A" onClick={onSelectAll}>
                    <Icon name="selectAll" fontSize="small" />
                </TooltipIconButton>
            )}
            {onEditFields && (
                <TooltipIconButton ref={editRef} label={text.mediaEditFields} onClick={onEditFields}>
                    <Icon name="edit" fontSize="small" />
                </TooltipIconButton>
            )}
            {onMove && (
                <TooltipIconButton ref={moveRef} label={text.mediaMoveTo} onClick={onMove}>
                    <Icon name="move" fontSize="small" />
                </TooltipIconButton>
            )}
            {onDelete && (
                <TooltipIconButton ref={deleteRef} label={text.delete} aria-keyshortcuts="Delete Backspace" onClick={onDelete}>
                    <Icon name="delete" fontSize="small" />
                </TooltipIconButton>
            )}
        </div>
    );
};

export default SelectionBar;
