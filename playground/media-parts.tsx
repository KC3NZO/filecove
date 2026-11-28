import { MediaFields } from "../src";
import { TRACK_LANGUAGES } from "./mocks/mock-media";

import type { MediaUploadFormParams, PropertyDefinition, PropertyDefinitionGroup, PropertyUpload } from "../src";

// What this site's backend takes into a video's parts, as an app offers what its own backend does:
// each a property of the video's it already shows (`PropertyDefinition.upload`), with the types it
// takes and what's asked of a file before it's sent. The media manager carries the file to the
// adapter's `uploadPart` with what the form held; the playground's backend (`mocks/mock-media.ts`)
// adds it to the video.

// The languages a file's name says, as "intro.fr.vtt" or "fr.vtt" does, by their codes.
const LANGUAGE_CODES: Record<string, string> = {
    en: "English",
    eng: "English",
    fr: "Français",
    fra: "Français",
    fre: "Français",
    de: "Deutsch",
    deu: "Deutsch",
    ger: "Deutsch",
    es: "Español",
    spa: "Español",
};

/** The language a track's file says it's in by its name, or nothing. */
const languageIn = (name: string) =>
    name
        .toLowerCase()
        .split(/[._\-\s]+/)
        .map((part) => LANGUAGE_CODES[part])
        .find(Boolean) ?? "";

const language: PropertyDefinition = {
    field: "language",
    label: "Language",
    type: "string",
    required: true,
    options: TRACK_LANGUAGES.map((name) => ({ value: name, label: name })),
};

const subtitleGroups: PropertyDefinitionGroup[] = [
    {
        id: "subtitles",
        properties: [
            language,
            { field: "forced", label: "Forced (shown with subtitles off, for speech in another language)", type: "boolean" },
        ],
    },
];

const audioTrackGroups: PropertyDefinitionGroup[] = [
    {
        id: "audio",
        properties: [language, { field: "default", label: "Play it by default", type: "boolean" }],
    },
];

const SubtitleFields = (form: MediaUploadFormParams) => <MediaFields {...form} groups={subtitleGroups} />;

const AudioTrackFields = (form: MediaUploadFormParams) => <MediaFields {...form} groups={audioTrackGroups} />;

// Held back without a language, which the backend files the track under.
const languageChosen = ({ values }: { values: Record<string, unknown> }) =>
    !!values.language || "Choose the language it's in.";

/** A video's subtitles: one file at a time, in WebVTT or SubRip, its language guessed from its name. */
export const subtitlesUpload: PropertyUpload = {
    label: "Add subtitles",
    accept: ".vtt,.srt,text/vtt",
    form: (files) => ({
        defaults: { language: languageIn(files[0]?.name ?? ""), forced: false },
        render: (form) => <SubtitleFields {...form} />,
        ready: languageChosen,
    }),
};

/** A video's audio tracks: one file at a time, in a language, the default one or not. */
export const audioTrackUpload: PropertyUpload = {
    label: "Add an audio track",
    accept: "audio/*",
    form: (files) => ({
        defaults: { language: languageIn(files[0]?.name ?? ""), default: false },
        render: (form) => <AudioTrackFields {...form} />,
        ready: languageChosen,
    }),
};

/** A poster of the video's own, in place of a frame of it, sent at once, as there's nothing to ask. */
export const posterUpload: PropertyUpload = {
    label: "Upload a poster",
    accept: "image/*",
};
