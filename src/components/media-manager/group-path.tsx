import type { DragEvent } from "react";

import { useDropTarget } from "../../hooks/use-drop-target";
import { useLocale } from "../../hooks/use-locale";
import Icon from "../icons/icon";
import ButtonBase from "../ui/button-base";
import Text from "../ui/text";
import { fmClasses } from "../../styles/classes";
import { cx } from "../../utils/cx";
import styles from "./group-path.module.css";

import type { DropTarget, FileEntry } from "../../types";

interface GroupPathProps {
    /** The library's name, where the path starts. */
    label: string;
    /** The groups gone into from its root, to the one open. */
    trail: readonly FileEntry[];
    /** A level above the library, before its name, as the move step's list of libraries is. */
    above?: { label: string; onOpen: () => void };
    /** Goes to the level with that many groups of the trail open. */
    onGoToLevel: (depth: number) => void;
    /** Whether the level it ends at names what's shown as a heading, as it does in the header. */
    heading?: boolean;
    /**
     * The level a step of the way leads to as somewhere what's dragged in the library can be dropped,
     * by how many groups of the trail it has open; without it, the steps take no drops, as in the move
     * step. A drag resting on a step goes back there, as a drag resting on a group goes into it.
     */
    dropTargetAt?: (depth: number) => DropTarget;
}

const NOT_DROPPING = (): DropTarget[] => [];

// How many groups of the trail the step a drag is over has open.
const depthAt = (event: DragEvent) => {
    const step = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-depth]") : null;

    return step ? Number(step.dataset.depth) : undefined;
};

/**
 * Where the group open is, as it was walked to, as it's only ever listed a level at a time: the
 * library's name and the groups on the way, each going back there, and the one open, which names
 * what's shown: the library itself, with no group open.
 */
const GroupPath = ({ label, trail, above, onGoToLevel, heading = true, dropTargetAt }: GroupPathProps) => {
    const { text } = useLocale();
    const before = trail.length > 0 ? [label, ...trail.slice(0, -1).map(({ name }) => name)] : [];
    // Each step before the one open, which is where what's dragged is already, or with what's dragged
    // from below it, a level it can be dropped in. One hook for all of them, by the step under the pointer.
    const drop = useDropTarget({
        targetsAt: dropTargetAt
            ? (event) => {
                  const depth = depthAt(event);

                  return depth === undefined ? [] : [dropTargetAt(depth)];
              }
            : NOT_DROPPING,
        onHold: (key) => {
            const depth = before.findIndex((_, each) => dropTargetAt?.(each).key === key);

            if (depth !== -1) {
                onGoToLevel(depth);
            }
        },
    });

    return (
        <nav aria-label={text.mediaGroupPath} className={cx(styles.path, fmClasses.mediaGroupPath)}>
            <ol className={styles.list} {...(dropTargetAt && drop.handlers)}>
                {above && (
                    <li className={styles.item}>
                        <ButtonBase title={above.label} className={styles.crumb} onClick={above.onOpen}>
                            <bdi>{above.label}</bdi>
                        </ButtonBase>
                        <Icon name="chevronRight" className={styles.separator} aria-hidden />
                    </li>
                )}
                {before.map((name, depth) => (
                    <li key={trail[depth - 1]?.id ?? ""} className={styles.item}>
                        <ButtonBase
                            title={name}
                            data-depth={depth}
                            data-drop-target={!!dropTargetAt && drop.dropKey === dropTargetAt(depth).key}
                            className={styles.crumb}
                            onClick={() => onGoToLevel(depth)}
                        >
                            <bdi>{name}</bdi>
                        </ButtonBase>
                        <Icon name="chevronRight" className={styles.separator} aria-hidden />
                    </li>
                ))}
                <li className={styles.item}>
                    <Text component={heading ? "h2" : "span"} noWrap aria-current="page" className={styles.current}>
                        <bdi>{trail.at(-1)?.name ?? label}</bdi>
                    </Text>
                </li>
            </ol>
        </nav>
    );
};

export default GroupPath;
