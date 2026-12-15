import { useEffect, useRef } from "react";
import type { RefObject } from "react";

// Left for the app's bundler to fill in, so its development build warns and its production one
// carries none of it (see `use-controlled.ts`).
declare const process: { env: { NODE_ENV?: string } };

/** A custom property the theme's rule sets on every root, so a root without it has no stylesheet. */
const THEME_PROPERTY = "--_fm-primary";

/**
 * Whether `next` is `previous` made again: the same function's source, or an object of the same
 * kind with the same keys, each the same value or a function of the same source. So an adapter or a
 * slot written inline, which is a new one each render, is told from one the app switched to.
 */
const madeAgain = (previous: unknown, next: unknown): boolean => {
    if (typeof previous === "function" && typeof next === "function") {
        return previous.toString() === next.toString();
    }

    if (typeof previous !== "object" || typeof next !== "object" || previous === null || next === null) {
        return false;
    }

    if (Object.getPrototypeOf(previous) !== Object.getPrototypeOf(next)) {
        return false;
    }

    const before = previous as Record<string, unknown>;
    const after = next as Record<string, unknown>;
    const keys = Object.keys(before);

    return (
        keys.length === Object.keys(after).length &&
        keys.every(
            (key) =>
                Object.hasOwn(after, key) &&
                (before[key] === after[key] ||
                    (typeof before[key] === "function" &&
                        typeof after[key] === "function" &&
                        before[key].toString() === after[key].toString())),
        )
    );
};

/**
 * In development, warns about props an app makes again each render that the component treats as
 * new, keyed by the name the warning gives them: an `adapter` (whose listings are dropped and listed
 * again) and a slot's component (which React mounts afresh). `watched` is only called in development.
 * A prop made again twice warns, once, so an app switching on purpose, to another backend made by the
 * same function, isn't warned on its first switch.
 */
export const useRecreatedWarning = (name: string, watched: () => Record<string, unknown>) => {
    if (process.env.NODE_ENV !== "production") {
        // The environment never changes while the page runs, so the hooks below always run, or never.
        /* oxlint-disable react/rules-of-hooks, react-hooks/rules-of-hooks */
        const previous = useRef<Record<string, unknown> | null>(null);
        const counts = useRef(new Map<string, number>());

        // After every render, against the last one committed.
        useEffect(() => {
            const current = watched();
            const before = previous.current;

            previous.current = current;

            if (!before) {
                return;
            }

            for (const [key, value] of Object.entries(current)) {
                const old = before[key];

                if (old === value || !madeAgain(old, value)) {
                    continue;
                }

                const count = (counts.current.get(key) ?? 0) + 1;

                counts.current.set(key, count);

                if (count === 2) {
                    console.error(
                        `${name}: \`${key}\` is a new ${typeof value === "function" ? "function" : "object"} on every render, ` +
                            `made again the same each time. ${
                                key.startsWith("slots.")
                                    ? "A slot's component made while rendering is a new type each time, so React mounts it afresh, losing its state."
                                    : "A new adapter drops the listings of the one before and lists every folder shown again."
                            } Define it outside the component, or keep it with \`useMemo\` or \`useCallback\`.`,
                    );
                }
            }
        });
        /* oxlint-enable react/rules-of-hooks, react-hooks/rules-of-hooks */
    }
};

let warnedOfUnknownMove = false;

/**
 * In development, warns once of an adapter whose `move` doesn't say what it made of what it moved, as
 * something picked went with it: its id may have changed, so it's taken out, with nothing on the screen
 * saying why.
 */
export const warnOfUnknownMove = (name: string) => {
    if (process.env.NODE_ENV !== "production" && !warnedOfUnknownMove) {
        warnedOfUnknownMove = true;
        console.error(
            `${name}: the adapter's \`move\` didn't say what the entries it moved are now, so those picked were taken out, ` +
                "as their ids may have changed. Resolve with them, `{ entries }`, one for each entry given, in their order, " +
                "or hand each to `onEntryDone` as its second argument.",
        );
    }
};

/**
 * In development, once the page has loaded and the root is shown, warns when the component's
 * stylesheet isn't in the page (no `filecove/styles.css` or `styles.layer.css` imported), or when
 * nothing gives the root a height, so it's as tall as its content: its parent has no height of its
 * own for the root's `height: 100%`, and lists that should scroll inside it grow with their entries.
 */
export const useRootChecks = (rootRef: RefObject<HTMLElement | null>, name: string) => {
    if (process.env.NODE_ENV !== "production") {
        /* oxlint-disable react/rules-of-hooks, react-hooks/rules-of-hooks */
        useEffect(() => {
            const root = rootRef.current;

            if (!root || typeof ResizeObserver === "undefined") {
                return;
            }

            const check = () => {
                if (getComputedStyle(root).getPropertyValue(THEME_PROPERTY) === "") {
                    console.error(
                        `${name}: its stylesheet isn't in the page. Import it once in your app, ` +
                            `\`import "filecove/styles.css";\`, or \`"filecove/styles.layer.css"\` to put it in a cascade layer.`,
                    );

                    return;
                }

                // The height it has, then the height of its content alone, measured with its own
                // sizing put aside for a moment and given back before the browser draws.
                const shown = root.getBoundingClientRect().height;
                const style = root.style.cssText;

                root.style.setProperty("height", "max-content", "important");
                root.style.setProperty("min-height", "0", "important");
                root.style.setProperty("max-height", "none", "important");
                root.style.setProperty("flex", "none", "important");
                root.style.setProperty("align-self", "flex-start", "important");

                const content = root.getBoundingClientRect().height;

                root.style.cssText = style;

                if (Math.abs(shown - content) < 1) {
                    console.error(
                        `${name}: nothing gives it a height, so it's as tall as its content (${Math.round(shown)}px), ` +
                            "and what should scroll inside it doesn't. It fills its parent (`height: 100%`), " +
                            "so give the parent a height, or give the component one through `style` or `className`.",
                    );
                }
            };

            let checked = false;
            const observer = new ResizeObserver(() => {
                // Not shown yet (inside something hidden): checked once it is.
                if (checked || root.getClientRects().length === 0) {
                    return;
                }

                checked = true;
                observer.disconnect();
                check();
            });
            // A stylesheet linked rather than bundled may still be loading as the page starts.
            const start = () => observer.observe(root);

            if (document.readyState === "complete") {
                start();
            } else {
                window.addEventListener("load", start, { once: true });
            }

            return () => {
                window.removeEventListener("load", start);
                observer.disconnect();
            };
        }, [name, rootRef]);
        /* oxlint-enable react/rules-of-hooks, react-hooks/rules-of-hooks */
    }
};
