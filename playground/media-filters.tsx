import { MediaFields } from "../src";

import type { MediaFilterChip, MediaFilterForm, PropertyDefinitionGroup, PropertyOption } from "../src";

// What this site's libraries can be narrowed by beside the search (`filterForm`), as an app offers what
// its backend can filter on. The media manager shows the form in a card from the header's Filters
// button, and the filters set as chips under the header, as `chips` names them; it hands what the form
// holds to the adapter's `search` as `filters`, from the level open down, and the playground's backend
// (`mocks/mock-media.ts`, `passesFilters`) applies them. Each form's `defaults` are nothing set.

type Values = Record<string, unknown>;

const labelOf = (options: PropertyOption<string>[], value: unknown) =>
    options.find((option) => option.value === value)?.label ?? String(value);

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** A chip for each value of a list, removing that value alone. */
const listChips = (values: Values, field: string, options: PropertyOption<string>[]): MediaFilterChip[] =>
    listOf(values[field]).map((item) => ({
        key: `${field}/${String(item)}`,
        label: labelOf(options, item),
        remove: (current: Values) => ({ ...current, [field]: listOf(current[field]).filter((each) => each !== item) }),
    }));

/** What the form holds without a field, as its chip leaves it. */
const without =
    (...fields: string[]) =>
    (current: Values) =>
        Object.fromEntries(Object.entries(current).filter(([key]) => !fields.includes(key)));

const DAY = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

/** A day as a date field holds it ("2024-03-01"), written out where the user is. */
const formatDay = (value: string) => {
    const [year, month, day] = value.split("-").map(Number);

    return DAY.format(new Date(year ?? 0, (month ?? 1) - 1, day ?? 1));
};

/** What a document is, by this site's own kinds, which the backend reads from its name. */
export const DOCUMENT_TYPES: PropertyOption<string>[] = [
    { value: "datasheet", label: "Datasheet" },
    { value: "certificate", label: "Certificate" },
    { value: "manual", label: "Manual" },
    { value: "report", label: "Report" },
    { value: "other", label: "Other" },
];

/** The languages this site's documents come in. */
export const DOCUMENT_LANGUAGES: PropertyOption<string>[] = [
    { value: "en", label: "English" },
    { value: "de", label: "German" },
    { value: "fr", label: "French" },
];

const USAGES: PropertyOption<string>[] = [
    { value: "owned", label: "Our own" },
    { value: "licensed", label: "Licensed" },
    { value: "editorial", label: "Editorial use only" },
];

const FORMATS: PropertyOption<string>[] = ["JPG", "PNG", "WEBP", "AVIF", "SVG", "TIFF"].map((format) => ({
    value: format,
    label: format,
}));

const pictureFields: PropertyDefinitionGroup[] = [
    {
        id: "filters",
        properties: [
            { field: "usage", label: "Usage", type: "string", options: USAGES },
            { field: "formats", label: "Format", type: "string", multiple: true, options: FORMATS },
            { field: "takenFrom", label: "Taken from", type: "date" },
            { field: "takenTo", label: "Taken until", type: "date" },
            { field: "commercial", label: "Only those for commercial use", type: "boolean" },
        ],
    },
];

/** The chips of what's set of a picture's filters, the two days one chip, as they're one filter. */
const pictureChips = ({ values }: { values: Values }): MediaFilterChip[] => {
    const { usage, takenFrom, takenTo, commercial } = values;
    const from = typeof takenFrom === "string" && takenFrom ? formatDay(takenFrom) : undefined;
    const to = typeof takenTo === "string" && takenTo ? formatDay(takenTo) : undefined;

    return [
        ...(usage ? [{ key: "usage", label: labelOf(USAGES, usage), remove: without("usage") }] : []),
        ...listChips(values, "formats", FORMATS),
        ...(from || to
            ? [
                  {
                      key: "taken",
                      label: from && to ? `Taken ${from} – ${to}` : from ? `Taken from ${from}` : `Taken until ${to}`,
                      remove: without("takenFrom", "takenTo"),
                  },
              ]
            : []),
        ...(commercial === true
            ? [{ key: "commercial", label: "For commercial use", remove: (current: Values) => ({ ...current, commercial: false }) }]
            : []),
    ];
};

/**
 * Pictures by their rights, their format and the day they were taken. The two days are one filter,
 * one chip, and held back while the first comes after the last (`ready`), the filters set before
 * staying meanwhile.
 */
export const imageFilterForm: MediaFilterForm = {
    defaults: { formats: [], commercial: false },
    render: (form) => <MediaFields {...form} groups={pictureFields} />,
    chips: pictureChips,
    ready: ({ values }) => {
        const { takenFrom, takenTo } = values;

        return (
            typeof takenFrom !== "string" ||
            typeof takenTo !== "string" ||
            takenFrom <= takenTo ||
            "The first day comes after the last."
        );
    },
};

const documentFields: PropertyDefinitionGroup[] = [
    {
        id: "filters",
        properties: [
            { field: "type", label: "Type", type: "string", options: DOCUMENT_TYPES },
            { field: "languages", label: "Language", type: "string", multiple: true, options: DOCUMENT_LANGUAGES },
            { field: "minPages", label: "At least, pages", type: "number", min: 1, step: 1 },
        ],
    },
];

/** Documents by their type, their language and how long they are, as "certificates in German" asks. */
export const documentFilterForm: MediaFilterForm = {
    defaults: { languages: [] },
    render: (form) => <MediaFields {...form} groups={documentFields} />,
    chips: ({ values }) => [
        ...(values.type ? [{ key: "type", label: labelOf(DOCUMENT_TYPES, values.type), remove: without("type") }] : []),
        ...listChips(values, "languages", DOCUMENT_LANGUAGES),
        ...(typeof values.minPages === "number"
            ? [{ key: "minPages", label: `At least ${values.minPages} pages`, remove: without("minPages") }]
            : []),
    ],
};

/** The forms by library, the same objects each time, as the media manager asks it at every level. */
export const imageFilters = () => imageFilterForm;
export const documentFilters = () => documentFilterForm;
