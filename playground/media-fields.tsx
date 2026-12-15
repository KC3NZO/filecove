import { useState } from "react";

import { MediaFields } from "../src";
import { ButtonBase, TextField } from "./ui";
import styles from "./media-fields.module.css";

import type {
    FileEntry,
    MediaFormState,
    MediaKind,
    MediaPickForm,
    MediaPickFormParams,
    MediaSection,
    PropertyDefinition,
    PropertyDefinitionGroup,
    PropertyEditParams,
    PropertyErrorKeyParams,
    PropertyRenderParams,
} from "../src";

// The playground's own form for each pick (`pickForm`), as a site's carousel would have it:
// everything here is the app's, its languages too, a picture's texts as a field per language, a
// video's title as one field with a tab a language. Its fields are drawn by `MediaFields`, from
// definitions as what an asset shows is. The media manager keeps what's filled in with the pick, and
// hands it back with what's chosen. Each finds its errors in what the playground's backend answers
// (`mocks/mock-save.ts`) by its `errorKey`, the request's key for it, or its keys: the video's
// title names one a language, and reads `errors` itself only to mark the tab of each language with
// one. Each form names those of the fields it has now (`errorKeys`), for its row's count.

/** The site's languages, which the media manager knows nothing of. */
export const LANGUAGES = [
    { code: "en", label: "English", dir: "ltr" },
    { code: "fr", label: "Français", dir: "ltr" },
    { code: "fa", label: "فارسی", dir: "rtl" },
] as const;

type Language = (typeof LANGUAGES)[number]["code"];

const POINTS = ["top-start", "top", "top-end", "start", "center", "end", "bottom-start", "bottom", "bottom-end"];

/** The request's key for a pick's field, as the playground's backend names it: `media.0.focus`. */
const keyOf =
    (field: string) =>
    ({ index }: PropertyErrorKeyParams) =>
        `media.${index}.${field}`;

/** The request's key for a pick's text in one language: `media.0.translations.en.title`. */
const translationKey = (index: number, code: Language, name: string) => `media.${index}.translations.${code}.${name}`;

/**
 * A field of the playground's own, drawn as it likes: where a picture's crop keeps its subject, set
 * through `save`, which keeps it with the pick at once, and missing while it's off. Its `errorKey` finds its
 * error, which the media manager shows under it; it only marks itself as wrong, and is described by
 * the message.
 */
const FocalPoint = ({ value, save, labelId, error, errorId }: PropertyRenderParams) => (
    <div role="radiogroup" aria-labelledby={labelId} aria-invalid={error} aria-describedby={errorId} className={styles.points}>
        {POINTS.map((point) => (
            <ButtonBase
                key={point}
                role="radio"
                aria-checked={(value ?? "center") === point}
                aria-label={point}
                disabled={!save}
                className={styles.point}
                onClick={() => save?.(point)}
            />
        ))}
    </div>
);

interface TranslatedTextProps extends PropertyEditParams {
    /** The text's name in the request's keys: `title` for `media.0.translations.en.title`. */
    name: string;
}

/**
 * One field holding a text in each of the site's languages, `{ en, fr, fa }`, a language at a time
 * under its tab, as a writer fills in only those they write in. Its `errorKey` names a key a
 * language, so the media manager counts it once and shows every language's messages under it; it
 * reads `errors` itself only to mark the tab of each language with one, and starts on the first.
 */
const TranslatedText = ({ name, value, onChange, id, labelId, errors, index, errorId }: TranslatedTextProps) => {
    const texts = (value ?? {}) as Partial<Record<Language, string>>;
    const failing = (code: Language) => index !== undefined && Object.hasOwn(errors, translationKey(index, code, name));
    const [shown, setShown] = useState<Language>(() => LANGUAGES.find(({ code }) => failing(code))?.code ?? "en");
    const language = LANGUAGES.find(({ code }) => code === shown) ?? LANGUAGES[0];

    return (
        <>
            <div className={styles.languages}>
                {LANGUAGES.map(({ code, label }) => (
                    <ButtonBase
                        key={code}
                        id={`${id}-${code}`}
                        lang={code}
                        aria-pressed={shown === code}
                        data-error={failing(code)}
                        className={styles.language}
                        onClick={() => setShown(code)}
                    >
                        {label}
                    </ButtonBase>
                ))}
            </div>
            <TextField
                id={id}
                value={texts[shown] ?? ""}
                error={failing(shown)}
                onChange={(event) => onChange({ ...texts, [shown]: event.target.value })}
                lang={shown}
                dir={language.dir}
                aria-labelledby={`${labelId} ${id}-${shown}`}
                aria-describedby={errorId}
            />
        </>
    );
};

/** A text in each of the site's languages as one field, under tabs, its errors found a key a language. */
const translated = (name: string, label: string, required = false): PropertyDefinition => ({
    field: name,
    label,
    required,
    errorKey: ({ index }) => LANGUAGES.map(({ code }) => translationKey(index, code, name)),
    render: ({ value }) =>
        Object.values((value ?? {}) as Record<string, string>)
            .filter(Boolean)
            .join(" · "),
    renderEdit: (params) => <TranslatedText {...params} name={name} />,
});

/** A text field in each of the site's languages, under one heading, keyed `name.code`. */
const perLanguage = (
    id: string,
    title: string,
    options: { multiline?: boolean; required?: Language } = {},
): PropertyDefinitionGroup => ({
    id,
    title,
    properties: LANGUAGES.map(({ code, label, dir }) => ({
        field: `${id}.${code}`,
        label,
        type: "string" as const,
        lang: code,
        dir,
        multiline: options.multiline,
        required: options.required === code,
        errorKey: ({ index }: PropertyErrorKeyParams) => translationKey(index, code, id),
    })),
});

const altKeys = LANGUAGES.map(({ code }) => `alt.${code}`);

const titleGroup = perLanguage("title", "Title");
const altGroup = perLanguage("alt", "Alt text", { multiline: true, required: "en" });

/** The backend's keys for the fields of these groups that have them, one entry a field. */
const keysOf = (groups: readonly PropertyDefinitionGroup[], { index, asset }: MediaFormState<MediaPickFormParams>) =>
    groups.flatMap(({ properties }) =>
        properties.flatMap((definition) => (definition.errorKey ? [definition.errorKey({ index, entry: asset })] : [])),
    );

/** A picture's fields as what it holds has them: no alt text while it's decorative, no focal point while it's whole. */
const pictureGroups = (values: Record<string, unknown>, cover: PropertyDefinition): PropertyDefinitionGroup[] => [
    titleGroup,
    ...(values.decorative ? [] : [altGroup]),
    {
        id: "layout",
        title: "Layout",
        properties: [
            cover,
            { field: "decorative", label: "Decorative, no alt text", type: "boolean" },
            {
                field: "fit",
                label: "Fit",
                type: "string",
                options: [
                    { value: "cover", label: "Fill the slide" },
                    { value: "contain", label: "Show it whole" },
                ],
            },
            {
                field: "focus",
                label: "Focal point",
                disabled: values.fit === "contain",
                // While it's off there's nothing to fix, so its error isn't shown or counted.
                errorKey: values.fit === "contain" ? undefined : keyOf("focus"),
                render: (params) => <FocalPoint {...params} />,
            },
        ],
    },
];

const coverField: PropertyDefinition = { field: "cover", label: "Cover of the carousel", type: "boolean" };

/**
 * A picture's: its title, its alt text unless it's decorative, which takes what was written, and how
 * it sits in the slide, its focal point off and forgotten while it's shown whole, when nothing's cut.
 * One pick at most is the cover: it says which is now, and taking it over takes it from that one.
 */
const PictureFields = (form: MediaPickFormParams) => {
    const { asset, values, setValues, choices, setChoiceValues } = form;
    const others = choices.filter((choice) => choice.asset.id !== asset.id && choice.values.cover);
    const cover = others[0]
        ? { ...coverField, label: `Cover of the carousel, now “${others[0].asset.name}”` }
        : coverField;

    return (
        <MediaFields
            {...form}
            setValues={(next) => {
                const kept = { ...next };

                if (kept.decorative) {
                    altKeys.forEach((key) => delete kept[key]);
                }

                if (kept.fit === "contain") {
                    delete kept.focus;
                }

                if (kept.cover) {
                    others.forEach((other) => setChoiceValues(other, ({ cover: _cover, ...rest }) => rest));
                }

                setValues(kept);
            }}
            groups={pictureGroups(values, cover)}
        />
    );
};

const videoGroups: PropertyDefinitionGroup[] = [
    { id: "about", properties: [translated("title", "Title", true)] },
    {
        id: "playback",
        title: "Playback",
        properties: [
            { field: "autoplay", label: "Play on its own, muted", type: "boolean" },
            { field: "loop", label: "Loop", type: "boolean" },
            {
                field: "start",
                label: "Start at (seconds)",
                type: "number",
                min: 0,
                errorKey: keyOf("start"),
            },
            {
                field: "showOn",
                label: "Show on",
                type: "string",
                multiple: true,
                errorKey: keyOf("showOn"),
                options: [
                    { value: "desktop", label: "Desktop" },
                    { value: "tablet", label: "Tablet" },
                    { value: "phone", label: "Phone" },
                ],
            },
        ],
    },
];

const audioGroups: PropertyDefinitionGroup[] = [
    perLanguage("title", "Title"),
    { id: "about", properties: [{ field: "keywords", label: "Keywords", type: "string", multiple: true }] },
];

const documentGroups: PropertyDefinitionGroup[] = [
    perLanguage("link", "Link text"),
    { id: "visibility", properties: [{ field: "until", label: "Show until", type: "date" }] },
];

// A picture's alt text and a video's title are left for the backend to refuse (`mocks/mock-save.ts`), to
// see its errors; a document's link text holds Choose back itself, as a form can.
const FORMS: Record<MediaKind, MediaPickForm> = {
    image: {
        defaults: { fit: "cover" },
        render: (form) => <PictureFields {...form} />,
        errorKeys: (form) => keysOf(pictureGroups(form.values, coverField), form),
    },
    video: {
        render: (form) => <MediaFields {...form} groups={videoGroups} />,
        errorKeys: (form) => keysOf(videoGroups, form),
    },
    audio: { render: (form) => <MediaFields {...form} groups={audioGroups} /> },
    document: {
        defaults: { "link.en": "Read it" },
        render: (form) => <MediaFields {...form} groups={documentGroups} />,
        ready: ({ values }) => !!values["link.en"] || "Write the English link text.",
    },
};

const creditGroups: PropertyDefinitionGroup[] = [
    { id: "licence", title: "Licence", properties: [{ field: "credit", label: "Credit", type: "string" }] },
];

/**
 * The Stock photos library's own form, which goes with it wherever it's picked: what any picture is
 * asked, and the credit its licence wants, which holds Choose back until it's written.
 */
const STOCK_FORM: MediaPickForm = {
    ...FORMS.image,
    render: (form) => (
        <>
            <PictureFields {...form} />
            <MediaFields {...form} groups={creditGroups} />
        </>
    ),
    ready: ({ values }) => !!values.credit || "Write the stock photo's credit.",
};

export const stockPickForm = () => STOCK_FORM;

const productGroups: PropertyDefinitionGroup[] = [
    altGroup,
    {
        id: "product",
        title: "Product",
        properties: [
            {
                field: "view",
                label: "View",
                type: "string",
                options: [
                    { value: "front", label: "Front" },
                    { value: "side", label: "Side" },
                    { value: "detail", label: "Detail" },
                ],
            },
        ],
    },
];

/**
 * The Product images library's own form, so a pick moved there from Images is asked something else: the
 * alt text written for it there stays, as both keep it under the same keys, and is wanted here before
 * it's chosen; one nothing was filled in for starts from this form's defaults.
 */
const PRODUCT_FORM: MediaPickForm = {
    defaults: { view: "front" },
    render: (form) => <MediaFields {...form} groups={productGroups} />,
    ready: ({ values }) => !!values["alt.en"] || "Write the product's English alt text.",
    errorKeys: (form) => keysOf(productGroups, form),
};

export const productPickForm = () => PRODUCT_FORM;

/** What the carousel asks of each pick, by its kind, for the libraries without a form of their own. */
export const pickForm = (asset: FileEntry, section: MediaSection) =>
    // A group has none of what's asked of an asset, so nothing is asked of it here.
    asset.kind === "folder" ? null : FORMS[section.kind];
