import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Ref } from "react";

import { useFormSend } from "../../hooks/use-form-send";
import { useLocale } from "../../hooks/use-locale";
import { fmClasses } from "../../styles/classes";
import { isolate } from "../../utils/bidi";
import { cx } from "../../utils/cx";
import { NO_ERRORS } from "../../utils/field-errors";
import { manyStandIn } from "../../utils/media";
import { formatValue, hasBuiltInEditor, isEmptyValue, readValue, sameValue } from "../../utils/property-value";
import PropertyInput from "../properties/property-input";
import Button from "../ui/button";
import Checkbox from "../ui/checkbox";
import Text from "../ui/text";
import TextField from "../ui/text-field";
import styles from "./media-edit-many.module.css";
import { FormFailure } from "./media-form";
import MediaStep, { StepSend } from "./media-step";

import type { PropertiesCache } from "../../store/properties-cache";
import type {
    FileAdapter,
    FileEntry,
    PropertyChanges,
    PropertyDefinition,
    PropertyDefinitionGroup,
    PropertyValues,
} from "../../types";
import type { PropertyInputHandle } from "../properties/property-input";

/** How a list's items change for each one: added to its own, taken out of them, or put in their place. */
type ListMode = "add" | "remove" | "replace";

/** What's to be done with a field ticked: a value put in place, or a list's items, as `mode` says. */
interface FieldChange {
    mode: ListMode | "set";
    value: unknown;
}

/** What each entry holds, by its id, once every one has come; or why that isn't shown. */
type Held = ReadonlyMap<string, PropertyValues> | "loading" | "unknown";

/** What a field holds across them, as far as it's known: written out, and the value they share. */
interface Summary {
    text: string | undefined;
    /** Their value when it's the same for all of them, which a ticked field starts from. */
    common: unknown;
}

interface MediaEditManyProps {
    /** What's changed, as it was when this opened: what's selected while browsing. */
    entries: readonly FileEntry[];
    /** The fields offered for all of them (`fieldsForMany`). */
    groups: readonly PropertyDefinitionGroup[];
    /** The library's adapter, its own or the media manager's. */
    adapter: FileAdapter;
    /** What's come of entries' properties already, so they aren't asked for again. */
    propertiesCache: PropertiesCache;
    backLabel: string;
    /** Closes it, nothing asked of the backend. */
    onCancel: () => void;
    /**
     * Told what was saved each time some was: all of what was asked, `done`, or what the backend
     * reported saved before it refused the rest, which stays to try again.
     */
    onSaved: (entries: FileEntry[], done: boolean) => void;
    /** Left while the backend was being asked, which may have saved some of it by then. */
    onLeft: () => void;
}

interface ManyFieldProps {
    definition: PropertyDefinition;
    /** What's to be done with it, while it's ticked. */
    change: FieldChange | undefined;
    /** What they hold of it now, written out, while that's known. */
    summary: string | undefined;
    /** The entry standing in for them (`manyStandIn`), for the definition's functions. */
    entry: FileEntry;
    entries: readonly FileEntry[];
    adapter: FileAdapter;
    /** What its ids are made from, as the app's fields may hold spaces. */
    baseId: string;
    /** While they're saved, when nothing can be changed. */
    sending: boolean;
    /** Given what saving needs of a list with something typed but not added yet. */
    handle: Ref<PropertyInputHandle>;
    onTick: (ticked: boolean) => void;
    onChange: (change: FieldChange) => void;
}

/** How many are asked for what they hold, to say whether they share a value; more than that, nothing's said. */
const SUMMARIZED_AT_MOST = 100;

/** How many requests run at once, asking what they hold or, without `updateManyProperties`, saving them. */
const AT_ONCE = 4;

/** How many of those left are named when a save is refused for some; the rest are counted. */
const NAMED_LEFT = 3;

const NO_CHANGES: ReadonlyMap<string, FieldChange> = new Map();
const NO_VALUES: PropertyValues = Object.freeze({});

/** Whether a property holds a list, whose items are added and taken out rather than only put in place. */
const isList = (definition: PropertyDefinition) => "multiple" in definition && !!definition.multiple;

/** A list's items, whatever it was handed: nothing, one value, or a list. */
const itemsOf = (value: unknown): readonly unknown[] =>
    Array.isArray(value) ? value : isEmptyValue(value) ? [] : [value];

/** A value as it's saved, as the properties' editor saves it: text trimmed. */
const cleaned = (definition: PropertyDefinition, value: unknown) =>
    definition.type === "string" && typeof value === "string" ? value.trim() : value;

/**
 * One field: its checkbox, ticked to change it, its label and what they hold of it now, and while it's
 * ticked, its control, as its definition draws it, with how a list changes before it.
 */
const ManyField = ({
    definition,
    change,
    summary,
    entry,
    entries,
    adapter,
    baseId,
    sending,
    handle,
    onTick,
    onChange,
}: ManyFieldProps) => {
    const locale = useLocale();
    const { text } = locale;
    const checkId = `${baseId}-check`;
    const labelId = `${baseId}-label`;
    const summaryId = `${baseId}-summary`;
    const inputId = `${baseId}-input`;

    const control = () => {
        if (!change) {
            return null;
        }

        const set = (value: unknown) => onChange({ ...change, value });
        const base = {
            definition,
            value: change.value,
            formattedValue: formatValue(definition, change.value, entry, locale),
            entry,
            entries,
            adapter,
            labelId,
            errors: NO_ERRORS,
        };

        if (definition.renderEdit) {
            return (
                <div className={styles.own}>
                    {definition.renderEdit({ ...base, id: inputId, onChange: set, disabled: sending, error: false })}
                </div>
            );
        }

        if (definition.type === "boolean") {
            return (
                <div className={styles.checkRow}>
                    <PropertyInput
                        definition={definition}
                        value={change.value}
                        onChange={set}
                        id={inputId}
                        labelId={labelId}
                        disabled={sending}
                    />
                    <Text component="label" htmlFor={inputId} variant="body2">
                        {definition.label}
                    </Text>
                </div>
            );
        }

        if (hasBuiltInEditor(definition)) {
            return (
                <PropertyInput
                    definition={definition}
                    value={change.value}
                    onChange={set}
                    id={inputId}
                    labelId={labelId}
                    disabled={sending}
                    handle={handle}
                />
            );
        }

        // Drawn by its `render` alone, which sets its value as it saves, at once.
        return (
            definition.render && (
                <div className={styles.own}>
                    {definition.render({
                        ...base,
                        save: sending
                            ? undefined
                            : (next: unknown) => {
                                  set(next);

                                  return Promise.resolve(true);
                              },
                        saving: false,
                    })}
                </div>
            )
        );
    };

    return (
        <div className={cx(styles.field, fmClasses.mediaEditField)} data-changed={!!change}>
            <div className={styles.head}>
                <Checkbox
                    id={checkId}
                    checked={!!change}
                    disabled={sending}
                    aria-label={text.mediaChangeField(definition.label)}
                    aria-describedby={summary ? summaryId : undefined}
                    onCheckedChange={(checked) => onTick(checked)}
                />
                <Text component="label" htmlFor={checkId} id={labelId} className={styles.label}>
                    {definition.label}
                    {definition.required && (
                        <span aria-hidden className={styles.required}>
                            {" *"}
                        </span>
                    )}
                </Text>
                {summary && (
                    <Text id={summaryId} variant="body2" color="secondary" noWrap className={styles.summary}>
                        <bdi>{summary}</bdi>
                    </Text>
                )}
            </div>
            {change && (
                <div className={styles.editor}>
                    {isList(definition) && (
                        <TextField
                            select
                            size="small"
                            value={change.mode}
                            disabled={sending}
                            className={styles.mode}
                            inputProps={{ "aria-label": text.mediaListChange(definition.label) }}
                            onChange={(event) => onChange({ ...change, mode: event.target.value as ListMode })}
                        >
                            <option value="add">{text.mediaListAdd}</option>
                            <option value="remove">{text.mediaListRemove}</option>
                            <option value="replace">{text.mediaListReplace}</option>
                        </TextField>
                    )}
                    {control()}
                </div>
            )}
        </div>
    );
};

/**
 * Edit fields…, for what's selected while browsing, in the library's place: the fields all of them
 * offer, each left as each one has it until it's ticked, then set the same for all of them, a list's
 * items added, taken out or put in place. What they hold now is said beside each, the same value,
 * none, or mixed, once each has said, for up to `SUMMARIZED_AT_MOST` of them. Save goes to the adapter's
 * `updateManyProperties`, or else to its `updateProperties`, one at a time, a few at once, a list's
 * items read from `properties` first; it stays until that's answered, to say why when some are refused,
 * naming those left, and then saves only those.
 */
const MediaEditMany = ({
    entries,
    groups,
    adapter,
    propertiesCache,
    backLabel,
    onCancel,
    onSaved,
    onLeft,
}: MediaEditManyProps) => {
    const locale = useLocale();
    const { text } = locale;
    const baseId = useId();
    const noteId = useId();
    const titleIds = useId();
    const stand = useMemo(() => manyStandIn(entries), [entries]);
    const [changes, setChanges] = useState(NO_CHANGES);
    // What's saved so far, so trying again asks only about the rest.
    const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set());
    const left = entries.filter(({ id }) => !gone.has(id));
    const { sending, failure, send } = useFormSend(text.mediaSaveFieldsFailed(left.length));
    const [held, setHeld] = useState<Held>(() => (entries.length > SUMMARIZED_AT_MOST ? "unknown" : "loading"));
    // What came of each so far, for adding to and taking from its lists without asking again.
    const knownRef = useRef(new Map<string, PropertyValues>());
    const handlesRef = useRef(new Map<string, PropertyInputHandle>());
    const sendingRef = useRef(false);
    const callbacks = useRef({ onLeft, onSaved });

    useEffect(() => {
        sendingRef.current = sending;
        callbacks.current = { onLeft, onSaved };
    });

    // Going away stops what was asked (`useFormSend`), but the backend may have saved some of it by then.
    useEffect(
        () => () => {
            if (sendingRef.current) {
                callbacks.current.onLeft();
            }
        },
        [],
    );

    // What an entry holds: what came for it already, or what its adapter's `properties` hands over, or
    // without that nothing, its definitions reading what they can from the entry itself.
    const valuesOf = async (entry: FileEntry, signal: AbortSignal): Promise<PropertyValues> => {
        const kept = knownRef.current.get(entry.id);
        const cached = propertiesCache.details(entry, adapter);
        const values =
            kept ??
            (cached?.status === "ready"
                ? (cached.value.values ?? NO_VALUES)
                : adapter.properties
                  ? ((await adapter.properties(entry, { signal })).values ?? NO_VALUES)
                  : NO_VALUES);

        knownRef.current.set(entry.id, values);

        return values;
    };

    const valuesOfRef = useRef(valuesOf);

    useEffect(() => {
        valuesOfRef.current = valuesOf;
    });

    // What each holds, asked a few at a time as this opens, shown once all have said; one failing says
    // nothing of any, as a value shared by the rest may not be its.
    useEffect(() => {
        if (entries.length > SUMMARIZED_AT_MOST) {
            return undefined;
        }

        const controller = new AbortController();
        const { signal } = controller;
        const queue = [...entries];
        const came = new Map<string, PropertyValues>();
        let failed = false;

        const next = async () => {
            for (let entry = queue.shift(); entry && !signal.aborted && !failed; entry = queue.shift()) {
                try {
                    came.set(entry.id, await valuesOfRef.current(entry, signal));
                } catch {
                    failed = true;
                }
            }
        };

        void Promise.all(Array.from({ length: AT_ONCE }, next)).then(() => {
            if (!signal.aborted) {
                setHeld(failed ? "unknown" : came);
            }
        });

        return () => controller.abort();
        // Only as it opens: its entries are those it opened with.
    }, []);

    const summaryOf = (definition: PropertyDefinition): Summary => {
        if (typeof held === "string") {
            return { text: undefined, common: undefined };
        }

        const values = entries.map((entry) => readValue(definition, held.get(entry.id) ?? NO_VALUES, entry));
        const [first] = values;

        if (!values.every((value) => sameValue(value, first))) {
            return { text: text.mediaFieldMixed, common: undefined };
        }

        return isEmptyValue(first)
            ? { text: text.propertiesNotSet, common: undefined }
            : { text: formatValue(definition, first, entries[0], locale) || undefined, common: first };
    };

    const definitions = useMemo(
        () =>
            new Map(
                groups.flatMap(({ properties }) =>
                    properties.map((definition) => [definition.field, definition] as const),
                ),
            ),
        [groups],
    );

    // Ticked, a field starts from the value they share, a list from nothing to add.
    const tick = (definition: PropertyDefinition, ticked: boolean) => {
        setChanges((previous) => {
            const next = new Map(previous);

            if (ticked) {
                next.set(
                    definition.field,
                    isList(definition) ? { mode: "add", value: [] } : { mode: "set", value: summaryOf(definition).common },
                );
            } else {
                next.delete(definition.field);
                handlesRef.current.delete(definition.field);
            }

            return next;
        });
    };

    // Held back with nothing ticked, or a field to be filled in ticked and left empty; a list's typed
    // item isn't known until it's saved, so a list isn't held.
    const emptyRequired = [...changes].find(([field, { value }]) => {
        const definition = definitions.get(field);

        return !!definition?.required && !isList(definition) && isEmptyValue(cleaned(definition, value));
    });
    const note =
        changes.size === 0
            ? text.mediaEditFieldsNone
            : emptyRequired
              ? text.mediaEditFieldsRequired(definitions.get(emptyRequired[0])?.label ?? "")
              : undefined;

    // What's saved, as the adapter takes it: values put in place, and items added and taken out, with
    // what's typed in a list but not added yet; a list's change with no items in it left out.
    const changesToSave = (): PropertyChanges => {
        const values: PropertyValues = {};
        const added: Record<string, readonly unknown[]> = {};
        const removed: Record<string, readonly unknown[]> = {};

        changes.forEach((change, field) => {
            const definition = definitions.get(field);

            if (!definition) {
                return;
            }

            const handle = handlesRef.current.get(field);
            const value = cleaned(definition, handle ? handle.flush() : change.value);

            if (change.mode === "set") {
                values[field] = isEmptyValue(value) && typeof value !== "string" ? null : value;
            } else if (change.mode === "replace") {
                values[field] = [...itemsOf(value)];
            } else if (itemsOf(value).length > 0) {
                (change.mode === "add" ? added : removed)[field] = itemsOf(value);
            }
        });

        return { values, added, removed };
    };

    // Each one's values without `updateManyProperties`: those put in place, and each list it changes as
    // it holds it now, with the items added that it lacks and without those taken out.
    const valuesFor = async (entry: FileEntry, saved: PropertyChanges, signal: AbortSignal) => {
        const lists = [...new Set([...Object.keys(saved.added), ...Object.keys(saved.removed)])];

        if (lists.length === 0) {
            return saved.values;
        }

        const holds = await valuesOf(entry, signal);
        const values = { ...saved.values };

        lists.forEach((field) => {
            const definition = definitions.get(field);
            const taken = saved.removed[field] ?? [];
            const kept = definition
                ? itemsOf(readValue(definition, holds, entry)).filter(
                      (item) => !taken.some((out) => sameValue(out, item)),
                  )
                : [];
            const fresh = (saved.added[field] ?? []).filter(
                (item, place, all) =>
                    !kept.some((there) => sameValue(there, item)) &&
                    all.findIndex((other) => sameValue(other, item)) === place,
            );

            values[field] = [...kept, ...fresh];
        });

        return values;
    };

    // Saves what's left, all at once through `updateManyProperties`, or each through `updateProperties`,
    // a few at a time, going on past those refused. Refused, what was saved first is told and the rest
    // stay; the first refusal is what's said.
    const save = async (saved: PropertyChanges, signal: AbortSignal) => {
        const went: FileEntry[] = [];
        const keep = () => {
            if (went.length > 0 && !signal.aborted) {
                setGone((previous) => new Set([...previous, ...went.map(({ id }) => id)]));
                callbacks.current.onSaved([...went], false);
            }
        };

        if (adapter.updateManyProperties) {
            const reported = new Set<string>();

            try {
                await adapter.updateManyProperties([...left], saved, {
                    signal,
                    onEntryDone: (entry) => {
                        if (!reported.has(entry.id)) {
                            reported.add(entry.id);
                            went.push(entry);
                        }
                    },
                });
            } catch (error) {
                keep();

                throw error;
            }

            return [...went, ...left.filter(({ id }) => !reported.has(id))];
        }

        const queue = [...left];
        const refusals: unknown[] = [];

        const next = async () => {
            for (let entry = queue.shift(); entry && !signal.aborted; entry = queue.shift()) {
                try {
                    await adapter.updateProperties?.(entry, await valuesFor(entry, saved, signal), { signal });
                    went.push(entry);
                } catch (error) {
                    refusals.push(error);
                }
            }
        };

        await Promise.all(Array.from({ length: AT_ONCE }, next));

        if (refusals.length > 0) {
            keep();

            throw refusals[0];
        }

        return went;
    };

    const submit = () => {
        const saved = changesToSave();

        if (
            Object.keys(saved.values).length === 0 &&
            Object.keys(saved.added).length === 0 &&
            Object.keys(saved.removed).length === 0
        ) {
            onCancel();

            return;
        }

        let went: FileEntry[] = [];

        send(
            async (signal) => {
                went = await save(saved, signal);
            },
            () => {
                sendingRef.current = false;
                callbacks.current.onSaved(went, true);
            },
        );
    };

    // Named once some were saved before the backend refused the rest.
    const notSaved =
        failure && gone.size > 0 && left.length > 0
            ? text.mediaNotSaved(
                  left.slice(0, NAMED_LEFT).map((entry) => isolate(entry.name)),
                  left.length,
              )
            : undefined;

    return (
        <MediaStep
            title={text.mediaEditFieldsTitle(entries.length, isolate(entries[0]?.name ?? ""))}
            backLabel={backLabel}
            onBack={onCancel}
            note={note}
            noteId={noteId}
            footer={
                <>
                    <Button color="inherit" onClick={onCancel}>
                        {text.cancel}
                    </Button>
                    <StepSend held={sending || note !== undefined} describedBy={note ? noteId : undefined} onClick={submit}>
                        {text.propertiesSave}
                    </StepSend>
                </>
            }
        >
            <Text variant="body2" color="secondary">
                {text.mediaEditFieldsHint}
            </Text>
            {failure && <FormFailure message={failure} detail={notSaved} />}
            <div className={cx(styles.groups, fmClasses.mediaEditFields)} aria-busy={held === "loading"}>
                {groups.map((group, groupIndex) => (
                    <div
                        key={group.id}
                        role="group"
                        aria-labelledby={group.title ? `${titleIds}-${groupIndex}` : undefined}
                        className={styles.group}
                    >
                        {group.title && (
                            <Text id={`${titleIds}-${groupIndex}`} component="h3" className={styles.groupTitle}>
                                {group.title}
                            </Text>
                        )}
                        {group.properties.map((definition, index) => (
                            <ManyField
                                key={definition.field}
                                definition={definition}
                                change={changes.get(definition.field)}
                                summary={summaryOf(definition).text}
                                entry={stand}
                                entries={entries}
                                adapter={adapter}
                                baseId={`${baseId}-${groupIndex}-${index}`}
                                sending={sending}
                                handle={(handle) => {
                                    if (handle) {
                                        handlesRef.current.set(definition.field, handle);
                                    } else {
                                        handlesRef.current.delete(definition.field);
                                    }
                                }}
                                onTick={(ticked) => tick(definition, ticked)}
                                onChange={(change) =>
                                    setChanges((previous) => new Map(previous).set(definition.field, change))
                                }
                            />
                        ))}
                    </div>
                ))}
            </div>
        </MediaStep>
    );
};

export default MediaEditMany;
