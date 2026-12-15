import { dedupe, manyMedia, push } from "../options";
import { childId, createMockAdapter, file, folder } from "./mock-adapter";
import { pictureAt, shrink, thumbnailSource } from "./mock-content";

import type {
    AssetProcessing,
    AssetState,
    EntryProperties,
    FileAdapter,
    FileContent,
    FileEntry,
    PropertyValues,
    SearchMatch,
    UploadOptions,
} from "../../src";
import type { MockNode } from "./mock-adapter";

// The media manager's libraries for the dev host (`?media`): a root each, of one kind, as a site's media
// library would keep them apart, pictures in two, on two backends: this site's, which delivers videos by
// HLS, and a stock library's, read-only. Each hands over its assets' values as plain data; what each
// asset shows of them, and how it plays, are the playground's, as an app's would be.

const PLACES = ["beach", "forest", "harbour", "mountains", "city", "desert", "lake", "meadow", "canyon", "glacier"];
const MOMENTS = ["sunrise", "noon", "sunset", "night"];
const DAY = 86_400_000;

/** A date some days before the playground's today, as ISO. */
const daysAgo = (days: number) => new Date(Date.UTC(2026, 9, 26) - days * DAY).toISOString();

/**
 * Pictures with made-up names and dates, newest first once sorted, spread over a few months, or with
 * `?media&many`, 10,000 of them over years.
 */
const pictures: MockNode[] = Array.from({ length: manyMedia ? 10_000 : 36 }, (_, index) => {
    const name = `${PLACES[index % PLACES.length]}-${MOMENTS[index % MOMENTS.length]}-${index + 1}`;
    const extension = ["jpg", "png", "webp", "avif"][index % 4];

    return file(
        `${name}.${extension}`,
        180_000 + ((index * 48_611) % 4_800_000),
        daysAgo(index * 2.7),
        `image/${extension === "jpg" ? "jpeg" : extension}`,
    );
});

const images: MockNode[] = [
    ...pictures,
    file("logo.svg", 3_800, "2026-10-20T09:12", "image/svg+xml"),
    // A format the browser can't draw, which still shows its thumbnail.
    file("print-proof.tiff", 9_400_000, "2026-10-13T16:02", "image/tiff"),
    // Hidden, so it's never shown.
    file(".thumbnails-index", 1_200, "2026-10-26T09:00"),
];

const videos: MockNode[] = [
    file("product-tour.mp4", 48_200_000, "2026-10-22T10:16", "video/mp4"),
    file("intro.webm", 12_700_000, "2026-09-08T19:40", "video/webm"),
    file("customer-story.mov", 230_000_000, "2026-08-14T15:30", "video/quicktime"),
    file("onboarding-part-1.mp4", 88_000_000, "2026-10-18T11:05", "video/mp4"),
    file("onboarding-part-2.mp4", 91_500_000, "2026-10-18T11:40", "video/mp4"),
    file("release-teaser.mp4", 18_300_000, "2026-10-25T17:20", "video/mp4"),
    file("webinar-recording.mp4", 640_000_000, "2026-07-02T14:00", "video/mp4"),
    file("drone-harbour.mov", 152_000_000, "2026-06-11T06:45", "video/quicktime"),
];

const audio: MockNode[] = [
    file("podcast-episode-12.mp3", 41_000_000, "2026-10-01T07:00", "audio/mpeg"),
    file("podcast-episode-11.mp3", 38_600_000, "2026-09-17T07:00", "audio/mpeg"),
    file("podcast-episode-10.mp3", 44_100_000, "2026-09-03T07:00", "audio/mpeg"),
    file("jingle.wav", 5_200_000, "2026-07-19T12:45", "audio/wav"),
    file("product-tour-voiceover.mp3", 6_800_000, "2026-10-21T16:30", "audio/mpeg"),
    file("hold-music.ogg", 3_900_000, "2026-05-28T10:10", "audio/ogg"),
    file("interview-raw.flac", 210_000_000, "2026-08-30T13:15", "audio/flac"),
];

// Groups inside each other, as this backend keeps them: to any depth, a series with its seasons, a
// collection with its albums, beside what's in no group at all.
const seasonOne: MockNode[] = [
    file("podcast-episode-1.mp3", 40_100_000, "2025-03-04T07:00", "audio/mpeg"),
    file("podcast-episode-2.mp3", 37_800_000, "2025-03-18T07:00", "audio/mpeg"),
    file("podcast-episode-3.mp3", 42_300_000, "2025-04-01T07:00", "audio/mpeg"),
];

const seasonTwo: MockNode[] = [
    file("podcast-episode-4.mp3", 39_500_000, "2025-09-02T07:00", "audio/mpeg"),
    file("podcast-episode-5.mp3", 41_700_000, "2025-09-16T07:00", "audio/mpeg"),
];

const audioGroups: MockNode[] = [
    folder("The Harbour Hour", "2025-09-16T07:00", [
        folder("Season 1", "2025-04-01T07:00", seasonOne),
        folder("Season 2", "2025-09-16T07:00", seasonTwo),
    ]),
    folder("Field recordings", "2026-02-11T10:00", [
        folder("Coasts", "2026-02-11T10:00", [
            file("gulls-at-dawn.flac", 62_000_000, "2026-02-11T10:00", "audio/flac"),
            file("low-tide.flac", 58_400_000, "2026-02-10T10:00", "audio/flac"),
        ]),
        // Nothing in it yet, to see an empty group.
        folder("Forests", "2026-01-20T10:00", []),
    ]),
];

const videoGroups: MockNode[] = [
    folder("Getting started", "2026-05-05T09:00", [
        folder("Season 1", "2026-05-05T09:00", [
            file("welcome.mp4", 34_000_000, "2026-05-01T09:00", "video/mp4"),
            file("your-first-project.mp4", 58_000_000, "2026-05-05T09:00", "video/mp4"),
        ]),
    ]),
];

const imageGroups: MockNode[] = [
    // The pictures groups of the other libraries have as their covers, as a site keeps them: assets of
    // this library like any, delivered in their sizes, which a group points at by id.
    folder("Covers", "2026-01-10T09:00", [
        file("the-harbour-hour.jpg", 1_800_000, "2025-03-01T09:00", "image/jpeg"),
        file("the-harbour-hour-season-1.jpg", 1_650_000, "2025-03-01T09:30", "image/jpeg"),
        file("the-harbour-hour-season-2.jpg", 1_720_000, "2025-08-20T09:00", "image/jpeg"),
        file("coasts.jpg", 2_100_000, "2026-01-10T09:00", "image/jpeg"),
        file("getting-started.jpg", 1_400_000, "2026-04-28T09:00", "image/jpeg"),
    ]),
    folder("Summer 2026", "2026-08-20T18:00", [
        folder("Harbour festival", "2026-08-20T18:00", [
            file("festival-stage.jpg", 2_400_000, "2026-08-20T18:00", "image/jpeg"),
            file("festival-crowd.jpg", 3_100_000, "2026-08-20T17:30", "image/jpeg"),
        ]),
        file("summer-poster.png", 1_200_000, "2026-06-01T09:00", "image/png"),
    ]),
];

// Pictures of what the site's shop sells, a library of their own beside Images, on the same backend, so
// one uploaded into the wrong one of the two can be moved into the other. It has no groups.
const products: MockNode[] = [
    file("contactor-front.jpg", 1_900_000, "2026-10-08T10:00", "image/jpeg"),
    file("contactor-side.jpg", 1_700_000, "2026-10-08T10:04", "image/jpeg"),
    file("contactor-terminals.jpg", 2_200_000, "2026-10-08T10:09", "image/jpeg"),
    file("relay-front.png", 1_300_000, "2026-09-15T14:20", "image/png"),
    file("breaker-front.webp", 640_000, "2026-08-27T09:30", "image/webp"),
];

/**
 * What this backend says of its groups, by id: what each is, what's written about it, and what it
 * points at, by id as a database relates them: its cover, a picture in Images, and a series' teaser,
 * a video in Videos, each an asset of its own library, with its own sizes, renditions and subtitles,
 * which the group only points at. The playground shows and changes them as it likes. Those left out
 * are only a name.
 */
const GROUPS: Record<string, { type: string; description?: string; cover?: string; teaser?: string }> = {
    "/audio/The Harbour Hour": {
        type: "Series",
        description: "Stories from the docks, every other Tuesday.",
        cover: "/images/Covers/the-harbour-hour.jpg",
        teaser: "/videos/intro.webm",
    },
    "/audio/The Harbour Hour/Season 1": {
        type: "Season",
        description: "Where it all began.",
        cover: "/images/Covers/the-harbour-hour-season-1.jpg",
    },
    "/audio/The Harbour Hour/Season 2": { type: "Season", cover: "/images/Covers/the-harbour-hour-season-2.jpg" },
    "/audio/Field recordings": { type: "Collection", description: "Sounds recorded outdoors." },
    "/audio/Field recordings/Coasts": {
        type: "Album",
        description: "Shorelines at first light.",
        cover: "/images/Covers/coasts.jpg",
    },
    "/audio/Field recordings/Forests": { type: "Album" },
    "/videos/Getting started": {
        type: "Series",
        description: "From signing up to your first project.",
        cover: "/images/Covers/getting-started.jpg",
    },
    "/videos/Getting started/Season 1": { type: "Season", cover: "/images/Covers/getting-started.jpg" },
    "/images/Covers": { type: "Collection", description: "The covers of this site's series and albums." },
    "/images/Summer 2026": {
        type: "Collection",
        description: "What the summer looked like.",
        cover: "/images/Summer 2026/summer-poster.png",
    },
    "/images/Summer 2026/Harbour festival": {
        type: "Album",
        cover: "/images/Summer 2026/Harbour festival/festival-stage.jpg",
    },
};

const documents: MockNode[] = [
    file("brand-guidelines.pdf", 2_400_000, "2026-06-30T12:00", "application/pdf"),
    file("price-list.pdf", 310_000, "2026-10-02T08:20", "application/pdf"),
    file("annual-report-2025.pdf", 8_900_000, "2026-03-14T09:00", "application/pdf"),
    file("press-kit.pdf", 4_100_000, "2026-09-22T15:45", "application/pdf"),
    file("terms-of-service.pdf", 190_000, "2026-01-05T10:00", "application/pdf"),
    file("media-plan.xlsx", 64_000, "2026-10-10T14:30"),
    // Datasheets, certificates and manuals in this site's languages, by the suffix of their names, for
    // its Documents' filters ("certificates in German").
    file("contactor-datasheet-en.pdf", 420_000, "2026-08-04T09:10", "application/pdf"),
    file("contactor-datasheet-de.pdf", 430_000, "2026-08-04T09:12", "application/pdf"),
    file("ce-certificate-en.pdf", 120_000, "2026-05-19T11:00", "application/pdf"),
    file("ce-certificate-de.pdf", 125_000, "2026-05-19T11:02", "application/pdf"),
    file("ce-certificate-fr.pdf", 124_000, "2026-05-19T11:04", "application/pdf"),
    file("ul-certificate-en.pdf", 98_000, "2026-07-01T16:30", "application/pdf"),
    file("installation-manual-de.pdf", 3_200_000, "2026-09-08T13:00", "application/pdf"),
    file("installation-manual-fr.pdf", 3_150_000, "2026-09-08T13:05", "application/pdf"),
];

const stock: MockNode[] = Array.from({ length: 18 }, (_, index) =>
    file(
        `stock-${PLACES[(index * 3) % PLACES.length]}-${String(index + 1).padStart(2, "0")}.jpg`,
        900_000 + ((index * 77_773) % 6_000_000),
        new Date(Date.UTC(2025, 11, 1) - index * 9 * DAY).toISOString(),
        "image/jpeg",
    ),
);

const siteRoots: Record<string, MockNode[]> = {
    "/images": [...imageGroups, ...images],
    "/products": products,
    "/videos": [...videoGroups, ...videos],
    "/audio": [...audioGroups, ...audio],
    "/documents": documents,
    // A library whose root refuses to be listed, to see the error.
    "/old": [{ ...folder("archive", "2020-01-01T00:00", []), fails: true }],
};

/** The root of the library an id of this site's is in, as ids are paths here. */
const libraryOf = (id: string) => Object.keys(siteRoots).find((root) => id === root || id.startsWith(`${root}/`));

const siteAdapter = createMockAdapter(siteRoots, { latency: [300, 900] });

/** This site's assets as its tree starts, by id, as the mock's adapter lists them, for what groups point at. */
const startingAssets = new Map<string, FileEntry>();

const indexAssets = (parent: string, nodes: MockNode[]) =>
    nodes.forEach((node) => {
        const id = childId(parent, node.name);

        if (node.children) {
            indexAssets(id, node.children);
        } else {
            startingAssets.set(id, {
                id,
                name: node.name,
                kind: "file",
                size: node.size,
                modifiedAt: node.modified ? new Date(node.modified) : undefined,
                mimeType: node.mimeType,
            });
        }
    });

Object.entries(siteRoots).forEach(([root, nodes]) => indexAssets(root, nodes));

const stockAdapter = createMockAdapter({ "/": stock }, { latency: [500, 1200] });

const wait = (ms: number, signal: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(resolve, ms);

        signal.addEventListener(
            "abort",
            () => {
                window.clearTimeout(timer);
                reject(signal.reason);
            },
            { once: true },
        );
    });

/** A number made up from a name, the same every time. */
const hashOf = (name: string) => [...name].reduce((hash, char) => (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0, 7);

const frameUrls = new Map<string, string>();

/**
 * The made-up picture of a file of that name, as a URL kept for the page's life, as a backend's
 * poster frames would be; a picture's own name gives the picture the image library shows.
 */
const frameUrl = (name: string) => {
    let url = frameUrls.get(name);

    if (!url) {
        url = URL.createObjectURL(thumbnailSource(name, "image/jpeg") as Blob);
        frameUrls.set(name, url);
    }

    return url;
};

// The widths this backend makes of a picture, for `srcset`.
const PICTURE_WIDTHS = [320, 640, 1280];

const sizedUrls = new Map<string, string>();

/** The URL of a picture's file at a width, kept for the page's life, as a CDN's would be. */
const sizedUrl = (name: string, width: number) => {
    const key = `${name}@${width}`;
    let url = sizedUrls.get(key);

    if (!url) {
        url = URL.createObjectURL(pictureAt(name, width));
        sizedUrls.set(key, url);
    }

    return url;
};

const isVideo = (entry: FileEntry) => entry.mimeType?.startsWith("video/") ?? false;
const isAudio = (entry: FileEntry) => entry.mimeType?.startsWith("audio/") ?? false;
const isImage = (entry: FileEntry) => entry.mimeType?.startsWith("image/") ?? false;

/** How many poster frames a video has, and which one is in use, as its backend chose. */
const framesOf = (entry: FileEntry) => {
    const hash = hashOf(entry.name);
    const count = 3 + (hash % 3);

    return { count, current: hash % count };
};

/** The name of a video's poster frame's made-up picture. */
const frameName = (entry: FileEntry, index: number) => `${entry.name.replace(/\.\w+$/, "")}-${index}.jpg`;

/**
 * The poster taken from a moment of a video (`at`, in seconds), or uploaded as a part of it (no `at`),
 * by its id, as this backend keeps it.
 */
const takenPosters = new Map<string, { at?: number; made: Date; blob: Blob; url: string }>();

// How long a frame may take to be taken before a made-up one stands in, in ms.
const FRAME_WORK = 5_000;

/** The frame of a video at a moment, as a transcoder would take it, or null when it can't be. */
const takeFrame = async (content: FileContent, at: number, signal: AbortSignal): Promise<Blob | null> => {
    const objectUrl = content.blob ? URL.createObjectURL(content.blob) : undefined;
    const video = document.createElement("video");
    const until = (event: string) =>
        new Promise<void>((resolve, reject) => {
            const timer = window.setTimeout(() => reject(new Error("Too slow.")), FRAME_WORK);

            video.addEventListener(
                event,
                () => {
                    window.clearTimeout(timer);
                    resolve();
                },
                { once: true },
            );
            video.addEventListener("error", () => reject(new Error("Unreadable.")), { once: true });
            signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        });

    try {
        const loaded = until("loadeddata");

        video.crossOrigin = "anonymous";
        video.muted = true;
        video.preload = "auto";
        video.src = objectUrl ?? content.url ?? "";
        await loaded;

        const sought = until("seeked");

        video.currentTime = at;
        await sought;

        const canvas = document.createElement("canvas");

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext("2d")?.drawImage(video, 0, 0);

        return await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    } catch {
        signal.throwIfAborted();

        return null;
    } finally {
        video.removeAttribute("src");
        video.load();

        if (objectUrl) {
            URL.revokeObjectURL(objectUrl);
        }
    }
};

const PICTURE_SIZES = [
    { width: 1920, height: 1080 },
    { width: 1080, height: 1350 },
    { width: 2048, height: 2048 },
    { width: 4000, height: 3000 },
];

const VIDEO_SIZES = [
    { width: 1920, height: 1080 },
    { width: 3840, height: 2160 },
    { width: 1280, height: 720 },
];

/** What a listing says of an asset, made up from its name: a picture's size, a video's or a sound's length. */
const mediaOf = (entry: FileEntry): FileEntry["media"] => {
    const hash = hashOf(entry.name);

    if (entry.name === "logo.svg") {
        return { width: 512, height: 512 };
    }

    if (isImage(entry)) {
        return PICTURE_SIZES[hash % PICTURE_SIZES.length];
    }

    if (isVideo(entry)) {
        return { ...VIDEO_SIZES[hash % VIDEO_SIZES.length], duration: 30 + (hash % 1800) };
    }

    if (isAudio(entry)) {
        return { duration: 60 + (hash % 3600) };
    }

    return undefined;
};

/**
 * What each file uploaded here was uploaded with, by its id, and when; or what it was last asked to
 * be made into since (`again`), which it stays usable through, HLS for the first time included; or
 * when it was moved into another library (`moved`), where its sizes are made again.
 */
const uploads = new Map<
    string,
    { values: Readonly<Record<string, unknown>>; at: number; again?: boolean; firstStream?: boolean; moved?: boolean }
>();

// A video that was never streamed, to make HLS of it from its view with nothing uploaded first.
const NOT_STREAMED = "drone-harbour.mov";

/** Whether a video is streamed as HLS: every one but that one and those uploaded without it. */
const streamed = (entry: FileEntry) => {
    const hls = uploads.get(entry.id)?.values.hls;

    return hls === undefined ? entry.name !== NOT_STREAMED : hls !== false;
};

/** What a piece of audio was last asked to be made into, by its id, and the transcript it had. */
const audioJobs = new Map<string, { at: number; language?: string; normalize: boolean; before?: string }>();

// How long a piece of audio takes to be transcribed or evened out, in ms.
const AUDIO_WORK = 8_000;

/** A piece of audio's transcript: the one being made once it's done, and until then the one it had. */
const transcriptOf = (entry: FileEntry) => {
    const job = audioJobs.get(entry.id);

    return job?.language && Date.now() - job.at >= AUDIO_WORK
        ? `What was said in ${entry.name}, written down in “${job.language}”.`
        : job?.before;
};

// A podcast's episode, which has a title, a show and the show's cover as its thumbnail.
const EPISODE = /^podcast-episode-(\d+)\./;

/**
 * What this backend delivers a picture by, which the media manager carries in `meta` without reading
 * it, for the app to draw it once it's chosen: `src`, its largest size, and `srcset`, the sizes made of
 * it for screens of every width, once they're made, so not for one uploaded without them, nor while
 * it's being worked on. A vector picture is one file at any size. Each size is made up from its name
 * and says its width, so which one the browser took shows, as the mock has no image server; so a
 * picture uploaded here is delivered as a made-up one too.
 */
const pictureDelivery = (entry: FileEntry) => {
    if (entry.mimeType === "image/svg+xml") {
        return { src: frameUrl(entry.name) };
    }

    const sized = uploads.get(entry.id)?.values.responsive !== false && !processingOf(entry);

    return {
        src: sizedUrl(entry.name, PICTURE_WIDTHS[PICTURE_WIDTHS.length - 1]),
        ...(sized ? { srcset: PICTURE_WIDTHS.map((width) => `${sizedUrl(entry.name, width)} ${width}w`).join(", ") } : {}),
    };
};

/**
 * What this backend delivers a video by, which the media manager carries in `meta` without reading
 * it, for the playground's own player and for the app once it's chosen: an HLS manifest, as a
 * transcoding backend hands over, once it's made, and the poster in use. `sample` is the playground's
 * alone, the MDN clip its stand-in player plays, as there's no HLS server behind the mock. A piece of
 * audio says it has a transcript, and a podcast's episode its title and show.
 */
const metaOf = (entry: FileEntry): FileEntry["meta"] => {
    if (isImage(entry)) {
        return pictureDelivery(entry);
    }

    if (isAudio(entry)) {
        const episode = EPISODE.exec(entry.name)?.[1];

        return {
            ...(transcriptOf(entry) ? { transcript: true } : {}),
            ...(episode ? { title: `Episode ${episode}`, show: "The Harbour Hour" } : {}),
        };
    }

    return isVideo(entry)
        ? {
              ...(streamed(entry) && !(uploads.get(entry.id)?.firstStream && renditionJobs(entry).some(unfinished))
                  ? { hls: `https://cdn.example.com/media${entry.id.replace(/\.\w+$/, "")}/master.m3u8` }
                  : {}),
              poster: takenPosters.get(entry.id)?.url ?? frameUrl(frameName(entry, framesOf(entry).current)),
              ...(takenPosters.get(entry.id)?.at !== undefined ? { posterAt: takenPosters.get(entry.id)?.at } : {}),
              sample: "https://mdn.github.io/shared-assets/videos/flower.mp4",
          }
        : undefined;
};

const RENDITIONS = ["2160p", "1080p", "720p", "480p", "360p"];
const LANGUAGE_NAMES = ["English", "Français", "Deutsch", "Español"];

/** A job of this backend's making a rendition: done, under way with how far along, waiting, or failed. */
export interface RenditionJob {
    name: string;
    status: "done" | "processing" | "queued" | "failed";
    /** From 0 to 1, while it's under way. */
    progress?: number;
    error?: string;
}

/** An audio track or subtitles of a video, as this backend lists them. */
export interface Track {
    language: string;
    default?: boolean;
    forced?: boolean;
}

/** The languages a video's tracks are in, as this backend names them. */
export const TRACK_LANGUAGES = LANGUAGE_NAMES;

/** A video's parts that take tracks, by the names the app's properties hand `uploadPart`. */
type TrackPart = "subtitles" | "audioTracks";

/** The tracks uploaded into videos since the page loaded, by the video's id, as this backend keeps them. */
const addedTracks = new Map<string, Record<TrackPart, Track[]>>();

/** An audio track being mixed into a video's stream, by the video's id, from when, and its language. */
const trackJobs = new Map<string, { at: number; language: string }>();

// How long an audio track takes to be mixed into a video's stream, in ms.
const TRACK_WORK = 6_000;

/**
 * A video's tracks of a part: those made up from its name, every video having an audio track in the
 * first language, the default, and those uploaded since, one marked the default taking it from the
 * rest.
 */
const tracksOf = (entry: FileEntry, part: TrackPart): Track[] => {
    const hash = hashOf(entry.name);
    const made =
        part === "audioTracks"
            ? LANGUAGE_NAMES.slice(0, 1 + (hash % 3)).map((language, index): Track => ({ language, default: index === 0 }))
            : LANGUAGE_NAMES.slice(0, hash % 4).map(
                  (language, index): Track => ({ language, forced: index === 1 && hash % 2 === 0 }),
              );
    const added = addedTracks.get(entry.id)?.[part] ?? [];
    const all = [...made, ...added];
    const preferred = added.findLast((track) => track.default);

    return preferred ? all.map((track) => ({ ...track, default: track === preferred })) : all;
};

// How fast a part is sent, in bytes a second, and how long it takes at least and at most, in ms, so a
// subtitle's few kilobytes still show their bar for a moment.
const PART_SPEED = 400_000;
const PART_TIME = [1_500, 8_000] as const;

/** Simulates sending a part's file, reporting progress as it goes, and stops as `signal` aborts. */
const sendPart = async (file: File, signal: AbortSignal, onProgress: (loaded: number, total: number) => void) => {
    const duration = Math.min(Math.max((file.size / PART_SPEED) * 1000, PART_TIME[0]), PART_TIME[1]);
    const started = performance.now();

    for (;;) {
        signal.throwIfAborted();

        const done = Math.min((performance.now() - started) / duration, 1);

        onProgress(Math.round(file.size * done), file.size);

        if (done === 1) {
            return;
        }

        await wait(100, signal);
    }
};

const unfinished = ({ status }: RenditionJob) => status === "queued" || status === "processing";

/** A video's poster: the frames to choose from, and the one in use. */
export interface PosterChoice {
    frames: string[];
    current: number;
}

// The video still being transcoded, its renditions made one after another from when the page loaded.
const PROCESSING = "release-teaser.mp4";
const STARTED = Date.now();
const SECONDS_EACH = 12;

// Renditions made one after another, `SECONDS_EACH` each, from `since`.
const madeSince = (names: string[], since: number): RenditionJob[] => {
    const elapsed = (Date.now() - since) / 1000;

    return names.map((name, index) => {
        const progress = (elapsed - index * SECONDS_EACH) / SECONDS_EACH;

        return progress >= 1
            ? { name, status: "done" }
            : progress > 0
              ? { name, status: "processing", progress }
              : { name, status: "queued" };
    });
};

/**
 * A video's renditions, as this backend's jobs stand right now: one uploaded here made from when it
 * was, or was asked to be again, in the qualities it was given, or none when it isn't streamed.
 */
const renditionJobs = (entry: FileEntry): RenditionJob[] => {
    const height = mediaOf(entry)?.height ?? 1080;
    const names = RENDITIONS.filter((each) => Number.parseInt(each) <= height);
    const upload = uploads.get(entry.id);

    if (upload) {
        const { qualities } = upload.values;

        return streamed(entry)
            ? madeSince(Array.isArray(qualities) ? names.filter((name) => qualities.includes(name)) : names, upload.at)
            : [];
    }

    if (!streamed(entry)) {
        return [];
    }

    if (entry.name === PROCESSING) {
        return madeSince(names, STARTED);
    }

    // One video in five has a rendition that failed.
    return names.map((name, index) =>
        hashOf(entry.name) % 5 === 0 && index === names.length - 1
            ? { name, status: "failed", error: "The encoder ran out of memory." }
            : { name, status: "done" },
    );
};

// How long a picture uploaded here takes to be made smaller or turned into another format, and a
// file named "broken" to be found broken, in ms.
const PICTURE_WORK = 4_000;
const CHECK_WORK = 5_000;

// How long the sizes of a picture moved into another library take to be made again there, in ms: long
// enough to go there and see it.
const MOVED_WORK = 12_000;

/**
 * What this backend is still doing to an asset, as a whole, for its tile, while it isn't usable
 * yet: a video's renditions, how far along all of them are and the one being made; a picture
 * uploaded here made smaller or turned into another format, with no percent, as that's one quick
 * request; a file uploaded with "broken" in its name failing once it's checked. Nothing once it's
 * done, or for what was never processed. A video whose rendition failed with the others done is
 * usable, as the rest play. What's asked of an asset since (`process`) leaves it usable meanwhile, as
 * what it has still works, and a piece of audio being transcribed; one that failed its check
 * passes it, asked again. A picture moved into another library isn't usable there until its sizes are
 * made again, as that library's are its own.
 */
const processingOf = (entry: FileEntry): AssetProcessing | undefined => {
    const upload = uploads.get(entry.id);
    const since = upload ? Date.now() - upload.at : Infinity;
    const usable = upload?.again ? { usable: true } : {};

    if (upload && /broken/i.test(entry.name)) {
        if (since < CHECK_WORK) {
            return { status: "processing", label: "Checking the file" };
        }

        if (!upload.again) {
            return { status: "failed", message: "The file couldn't be decoded, so nothing could be made of it." };
        }
    }

    if (isAudio(entry)) {
        const job = audioJobs.get(entry.id);
        const done = job ? Date.now() - job.at : Infinity;

        return job && done < AUDIO_WORK
            ? {
                  status: "processing",
                  usable: true,
                  progress: done / AUDIO_WORK,
                  label: job.language ? "Transcribing" : "Normalizing loudness",
              }
            : undefined;
    }

    if (isVideo(entry)) {
        const track = trackJobs.get(entry.id);
        const mixing = track ? Date.now() - track.at : Infinity;

        // It plays all the while, with the tracks it had.
        if (track && mixing < TRACK_WORK) {
            return {
                status: "processing",
                usable: true,
                progress: mixing / TRACK_WORK,
                label: `Adding the ${track.language} audio track`,
            };
        }

        const jobs = renditionJobs(entry);

        if (!jobs.some(unfinished)) {
            return undefined;
        }

        const under = jobs.find(({ status }) => status === "processing");
        const done = jobs.reduce(
            (sum, job) => sum + (job.status === "processing" ? (job.progress ?? 0) : job.status === "queued" ? 0 : 1),
            0,
        );

        return {
            status: "processing",
            progress: done / jobs.length,
            label: under ? `Making the ${under.name} rendition` : "Waiting for the transcoder",
            ...usable,
        };
    }

    if (upload?.moved && isImage(entry)) {
        return since < MOVED_WORK
            ? { status: "processing", progress: since / MOVED_WORK, label: "Making its sizes again" }
            : undefined;
    }

    if (upload && isImage(entry) && since < PICTURE_WORK) {
        const { format, optimize, responsive } = upload.values;

        if (typeof format === "string" && format && entry.mimeType !== `image/${format}`) {
            return { status: "processing", label: `Converting to ${format.toUpperCase()}`, ...usable };
        }

        if (responsive) {
            return { status: "processing", label: "Making responsive sizes", ...usable };
        }

        if (optimize) {
            return { status: "processing", label: "Optimizing", ...usable };
        }
    }

    return undefined;
};

/** An asset as this backend lists it: what it's like, how it's delivered, and its processing. */
const listedAs = (entry: FileEntry): FileEntry => ({
    ...entry,
    // A new poster is a change to the asset, so its thumbnail is asked for again.
    modifiedAt: takenPosters.get(entry.id)?.made ?? entry.modifiedAt,
    media: mediaOf(entry),
    meta: metaOf(entry),
    processing: processingOf(entry),
});

/** How assets being processed stand now, by id: still under way, failed, or done, as now listed. */
const statesOf = (entries: readonly FileEntry[]): Record<string, AssetState> =>
    Object.fromEntries(
        entries.map((entry): [string, AssetState] => {
            const now = listedAs(entry);

            return [entry.id, now.processing ?? { status: "ready", entry: now }];
        }),
    );

/**
 * Asks this backend how a video's renditions stand, as a renderer of the app's would poll its API
 * (or listen to its socket) to show them live.
 */
export const pollRenditions = (entry: FileEntry): Promise<RenditionJob[]> =>
    new Promise((resolve) => window.setTimeout(() => resolve(renditionJobs(storedAs(entry))), 150));

/**
 * The format a file is in, as this backend names it: the one a picture uploaded here was turned
 * into, or its own.
 */
const formatOf = (entry: FileEntry) => {
    const format = uploads.get(entry.id)?.values.format;

    return typeof format === "string" && format
        ? format.toUpperCase()
        : (entry.name.split(".").pop()?.toUpperCase() ?? "");
};

/** What's saved of an asset's editable properties, by adapter and id, as a backend keeps it. */
const savedValues = new Map<string, PropertyValues>();

/** When a group's cover was last changed, by the same keys, so its thumbnail is asked for again. */
const coversChanged = new Map<string, Date>();

/** A day some months before the playground's today, made up from a name, as ISO: "2026-05-14". */
const dayOf = (hash: number) => new Date(Date.UTC(2026, 4, 1) - (hash % 400) * DAY).toISOString().slice(0, 10);

/** What a document is, by its name, as this site's backend files them. */
const documentTypeOf = (name: string) =>
    /certificate/i.test(name)
        ? "certificate"
        : /datasheet/i.test(name)
          ? "datasheet"
          : /manual|guidelines/i.test(name)
            ? "manual"
            : /report/i.test(name)
              ? "report"
              : "other";

/** The language a document is in, by the suffix of its name, English without one. */
const languageOf = (name: string) => /-(de|fr|en)\.[a-z]+$/i.exec(name)?.[1].toLowerCase() ?? "en";

/** Whether a filter holds anything, as an empty text or list, `false` and nothing don't. */
const isSet = (value: unknown) =>
    !(value === undefined || value === null || value === "" || value === false || (Array.isArray(value) && value.length === 0));

/**
 * Whether an asset's values pass the site's filters (`playground/media-filters.tsx`), as its backend
 * would apply them in its query: a picture's usage, formats, the days it was taken between and whether
 * it's for commercial use, a document's type, languages and least pages. What isn't set lets anything
 * through, and a value an asset hasn't, as a picture's language, lets it through none set.
 */
const passesFilters = (values: PropertyValues, filters: Readonly<Record<string, unknown>>) => {
    const { usage, formats, takenFrom, takenTo, commercial, type, languages, minPages } = filters;
    const taken = typeof values.takenOn === "string" ? values.takenOn : "";

    return (
        (!isSet(usage) || values.usage === usage) &&
        (!Array.isArray(formats) || formats.length === 0 || formats.includes(values.format)) &&
        (typeof takenFrom !== "string" || !takenFrom || taken >= takenFrom) &&
        (typeof takenTo !== "string" || !takenTo || (taken !== "" && taken <= takenTo)) &&
        (commercial !== true || values.commercial === true) &&
        (!isSet(type) || values.type === type) &&
        (!Array.isArray(languages) || languages.length === 0 || languages.includes(values.language)) &&
        (typeof minPages !== "number" || Number(values.pages) >= minPages)
    );
};

const isEntry = (value: unknown): value is FileEntry =>
    typeof value === "object" && value !== null && "id" in value && "kind" in value;

/**
 * The asset a group points at, its cover or its teaser, by `${readOnly}:${id}`: the one saved with it
 * since, or none, or else the one it came with. The mock keeps the asset as it was picked, where a
 * real backend would keep its id, and as ids here are paths, one moved or deleted since is lost to it.
 */
const relatedOf = (group: FileEntry, key: string, field: "cover" | "teaser"): FileEntry | undefined => {
    const saved = savedValues.get(key);

    if (saved && field in saved) {
        const value = saved[field];

        return isEntry(value) ? value : undefined;
    }

    const id = GROUPS[group.id]?.[field];

    return id ? startingAssets.get(id) : undefined;
};

/**
 * An asset something points at, all of them this site's, as it's listed now rather than as it was
 * picked: its name, and its delivery as it is now, a teaser's HLS once its renditions are made, a
 * cover's sizes once they're made.
 */
const asListedNow = (entry: FileEntry): FileEntry => {
    const name = savedValues.get(`false:${entry.id}`)?.name;
    const listed = listedAs(storedAs(entry));

    return typeof name === "string" ? { ...listed, name } : listed;
};

/** A group's values with the assets they point at as listed now: a cover, a teaser, a poster and a gallery's. */
const listedNow = (values: PropertyValues): PropertyValues => ({
    ...values,
    ...Object.fromEntries(
        (["cover", "teaser", "poster"] as const)
            .filter((field) => isEntry(values[field]))
            .map((field) => [field, asListedNow(values[field] as FileEntry)]),
    ),
    ...(Array.isArray(values.gallery)
        ? {
              gallery: values.gallery.map((each: { asset?: unknown }) =>
                  isEntry(each.asset) ? { ...each, asset: asListedNow(each.asset) } : each,
              ),
          }
        : {}),
});

/**
 * An asset's values, as this backend keeps them, by its own keys: what a file is like, what was
 * written about it, how a video is delivered, and what's saved over them. Plain data, as JSON
 * would bring it; the playground's definitions decide what's shown of it, and how.
 */
const propertiesOf = (entry: FileEntry, key: string, stock: boolean): EntryProperties => {
    if (entry.kind === "folder") {
        const { cover: _cover, teaser: _teaser, ...saved }: PropertyValues = savedValues.get(key) ?? {};
        const cover = relatedOf(entry, key, "cover");
        const teaser = relatedOf(entry, key, "teaser");

        return {
            values: listedNow({
                name: entry.name,
                type: GROUPS[entry.id]?.type ?? "",
                description: GROUPS[entry.id]?.description ?? "",
                ...saved,
                ...(cover && { cover }),
                ...(teaser && { teaser }),
            }),
        };
    }

    const hash = hashOf(entry.name);
    const values: PropertyValues = { name: entry.name, format: formatOf(entry), tags: [] };

    if (isImage(entry)) {
        Object.assign(values, {
            alt: "",
            caption: "",
            takenOn: dayOf(hash),
            usage: stock ? "licensed" : hash % 3 === 0 ? "editorial" : "owned",
            commercial: stock || hash % 2 === 0,
            credit: stock ? "Northwind Stock" : "",
        });
    } else if (isVideo(entry)) {
        const { count, current } = framesOf(entry);
        const taken = takenPosters.get(entry.id);

        Object.assign(values, {
            poster: {
                frames: [
                    ...Array.from({ length: count }, (_, index) => frameUrl(frameName(entry, index))),
                    ...(taken ? [taken.url] : []),
                ],
                current: taken ? count : current,
            } satisfies PosterChoice,
            renditions: renditionJobs(entry),
            audioTracks: tracksOf(entry, "audioTracks"),
            subtitles: tracksOf(entry, "subtitles"),
            manifest: String(entry.meta?.hls ?? ""),
            caption: "",
        });
    } else if (isAudio(entry)) {
        values.bitrate = [128, 192, 256, 320][hash % 4];
        values.transcript = transcriptOf(entry) ?? "";
    } else {
        values.pages = 2 + (hash % 60);
        values.type = documentTypeOf(entry.name);
        values.language = languageOf(entry.name);
    }

    return { values: { ...values, ...savedValues.get(key) } };
};

/** What assets renamed were called when they came, by `${readOnly}:${id}`, which the mock's tree still has. */
const storedNames = new Map<string, string>();

/** An asset as the mock's tree has it, whatever it's been renamed to, for what's made from its name. */
const storedAs = (entry: FileEntry, readOnly = false): FileEntry => ({
    ...entry,
    name: storedNames.get(`${readOnly}:${entry.id}`) ?? entry.name,
});

/**
 * An entry as a media backend lists it: an asset with what its listing says; a group with what it is,
 * what's written about it, and its cover and teaser as they're listed now, nested as an API's resource
 * would hand them over, for the app to draw them by their own delivery.
 */
const listedEntry = (entry: FileEntry, readOnly: boolean): FileEntry => {
    if (entry.kind === "file") {
        return listedAs(entry);
    }

    const key = `${readOnly}:${entry.id}`;
    const saved = savedValues.get(key);
    const cover = relatedOf(entry, key, "cover");
    const teaser = relatedOf(entry, key, "teaser");

    return {
        ...entry,
        modifiedAt: coversChanged.get(key) ?? entry.modifiedAt,
        meta: {
            type: saved?.type ?? GROUPS[entry.id]?.type,
            description: saved?.description ?? GROUPS[entry.id]?.description,
            ...(cover && { cover: asListedNow(cover) }),
            ...(teaser && { teaser: asListedNow(teaser) }),
        },
    };
};

/**
 * Makes an adapter of the mock a media backend: what its listings say of each asset (`media`, and
 * a video's delivery in `meta`), a video's poster frame in use as its thumbnail, and its properties,
 * with what's saved of them kept here.
 */
const mediaBackend = (adapter: FileAdapter, readOnly = false): FileAdapter => ({
    ...adapter,
    // Keeps what each file was uploaded with, which the library's upload form held, as this
    // backend acts on it: a video streamed or not, in the qualities chosen, a picture turned into
    // another format.
    upload: async (file, folderId, options) => {
        const sent = await adapter.upload?.(file, folderId, options);
        const entry = sent && ("entry" in sent ? sent.entry : sent);

        if (entry) {
            uploads.set(entry.id, { values: options.values ?? {}, at: Date.now() });
        }

        return entry && listedAs(entry);
    },
    // A new file in an asset's place is made into what it's delivered as again, from what the upload
    // form held for it, as an upload is, and what was made of the old one goes: a poster taken from it,
    // a piece of audio's transcript or evening out.
    replace: async (entry, file, options) => {
        const replaced = await adapter.replace?.(entry, file, options);

        uploads.set(entry.id, { values: options.values ?? {}, at: Date.now() });
        takenPosters.delete(entry.id);
        audioJobs.delete(entry.id);

        return replaced && listedAs(replaced);
    },
    // A file sent into a part of a video, as its backend would take it: subtitles in a language, forced
    // or not, an audio track in a language, the default one or not, mixed into the video's stream for a
    // few seconds after, while it plays all the same, or a poster of its own, in use from then on.
    // Refused: a file with "fail" in its name, and a language the video has that part in already, once
    // it's sent, as a backend would find it.
    uploadPart: async (entry, part, file, { signal, onProgress, values }) => {
        if (readOnly) {
            throw new Error("These videos can't be changed.");
        }

        if (!isVideo(entry)) {
            throw new Error(`“${entry.name}” has no parts to upload into.`);
        }

        if (/fail/i.test(file.name)) {
            throw new Error(`The server refused “${file.name}”.`);
        }

        await sendPart(file, signal, onProgress);

        if (part === "poster") {
            const key = `${readOnly}:${entry.id}`;
            const saved = { ...savedValues.get(key) };

            // It's the poster in use now, over a frame picked before.
            delete saved.poster;
            savedValues.set(key, saved);
            takenPosters.set(entry.id, { made: new Date(), blob: file, url: URL.createObjectURL(file) });

            return listedAs(entry);
        }

        if (part !== "subtitles" && part !== "audioTracks") {
            throw new Error(`This backend has no part called “${part}”.`);
        }

        const language = typeof values?.language === "string" && values.language ? values.language : "English";

        if (tracksOf(entry, part).some((track) => track.language === language)) {
            throw new Error(
                part === "subtitles"
                    ? `“${entry.name}” has ${language} subtitles already.`
                    : `“${entry.name}” has a ${language} audio track already.`,
            );
        }

        const added = addedTracks.get(entry.id) ?? { subtitles: [], audioTracks: [] };
        const track: Track =
            part === "subtitles" ? { language, forced: !!values?.forced } : { language, default: !!values?.default };

        addedTracks.set(entry.id, { ...added, [part]: [...added[part], track] });

        if (part === "audioTracks") {
            trackJobs.set(entry.id, { at: Date.now(), language });
        }

        return listedAs(entry);
    },
    // Takes on what's asked of an asset already uploaded, which its process form held, refusing
    // nothing ticked, to see it refused: from now on its listing says it's being processed. A video
    // stops being streamed at once, and its poster is taken before this answers, as neither is long.
    process: (entry, values, { signal }) =>
        wait(300, signal).then(async () => {
            const before = uploads.get(entry.id);

            if (isAudio(entry)) {
                if (!values.transcribe && !values.normalize) {
                    throw new Error("Tick what to make of it first.");
                }

                audioJobs.set(entry.id, {
                    at: Date.now(),
                    language: values.transcribe ? String(values.language || "en") : undefined,
                    normalize: !!values.normalize,
                    before: transcriptOf(entry),
                });

                return;
            }

            if (isVideo(entry)) {
                const streaming = !!entry.meta?.hls;
                const make = !!values.hls && (!streaming || !!values.remake);
                const stop = streaming && !values.hls;
                const posterAt = typeof values.posterAt === "number" ? values.posterAt : undefined;

                if (!make && !stop && posterAt === undefined) {
                    throw new Error("Change something first: HLS, its renditions or the poster.");
                }

                // A refusal naming a field, as a Laravel validation error does.
                if (make && Array.isArray(values.qualities) && values.qualities.includes("2160p")) {
                    if ((entry.media?.height ?? 0) < 2160) {
                        throw Object.assign(new Error("The given data was invalid."), {
                            errors: { qualities: [`“${entry.name}” isn't tall enough to make 2160p from.`] },
                        });
                    }
                }

                if (posterAt !== undefined) {
                    const content = await adapter.content?.(entry, { signal, purpose: "preview", onProgress: () => {} });
                    const frame = content && (await takeFrame(content, posterAt, signal));
                    const blob = frame ?? (thumbnailSource(`${frameName(entry, 0)}@${posterAt}`, "image/jpeg") as Blob);
                    const key = `${readOnly}:${entry.id}`;
                    const saved = { ...savedValues.get(key) };

                    // It's the poster in use now, over a frame picked before.
                    delete saved.poster;
                    savedValues.set(key, saved);
                    takenPosters.set(entry.id, {
                        at: posterAt,
                        made: new Date(),
                        blob,
                        url: URL.createObjectURL(blob),
                    });
                }

                if (make || stop) {
                    uploads.set(entry.id, {
                        values: { ...before?.values, ...values },
                        at: Date.now(),
                        again: true,
                        firstStream: make && !streaming,
                    });
                }

                return;
            }

            if (!values.responsive && !values.optimize && !values.format) {
                throw new Error("Tick what to make of it first.");
            }

            uploads.set(entry.id, {
                values: { ...before?.values, ...values },
                at: Date.now(),
                again: true,
            });
        }),
    list: (folderId, options) =>
        adapter.list(folderId, options).then((result) => {
            const entries = result.entries.map((entry) => listedEntry(entry, readOnly));

            return { ...result, entries: reversedLevels.has(folderId) ? entries.reverse() : entries };
        }),
    // What's found is as it's listed, and the groups on the way to it too, whole as a backend's would be,
    // so one gone into from a result has what it has when it's walked to. With filters set, every page
    // of what the name matches, everything with nothing typed, is gone through, and only the assets
    // whose values pass them are handed over, at once, as a backend applying them in its query would
    // page only those; groups aren't among them, as the filters are about assets.
    search: async (rootId, query, options) => {
        const listed = (match: SearchMatch): SearchMatch => ({
            ...match,
            entry: listedEntry(match.entry, readOnly),
            trail: match.trail.map((group) => listedEntry({ ...group, kind: "folder" }, readOnly)),
        });
        const { filters } = options;

        if (!adapter.search) {
            return { matches: [] };
        }

        if (!filters || !Object.values(filters).some(isSet)) {
            const result = await adapter.search(rootId, query, options);

            return { ...result, matches: result.matches.map(listed) };
        }

        const found: SearchMatch[] = [];
        let cursor: string | undefined;

        do {
            const page = await adapter.search(rootId, query, { ...options, cursor });

            found.push(...page.matches);
            cursor = page.nextCursor;
        } while (cursor !== undefined);

        return {
            matches: found
                .filter(
                    ({ entry }) =>
                        entry.kind === "file" &&
                        passesFilters(propertiesOf(entry, `${readOnly}:${entry.id}`, readOnly).values ?? {}, filters),
                )
                .map(listed),
        };
    },
    // How its assets' processing stands, asked by the media manager as it polls, or with `?push`,
    // pushed every second as a socket would, rather than asked.
    ...(push
        ? {
              watchProcessing: (entries: FileEntry[], onChange: (id: string, state: AssetState) => void) => {
                  const timer = window.setInterval(
                      () => Object.entries(statesOf(entries)).forEach(([id, state]) => onChange(id, state)),
                      1_000,
                  );

                  return () => window.clearInterval(timer);
              },
          }
        : {
              processing: (entries: FileEntry[], { signal }: { signal: AbortSignal }) =>
                  wait(150, signal).then(() => statesOf(entries)),
          }),
    thumbnail: (entry, options) => {
        // A group's is its cover's, for those that have one, the picture it points at.
        if (entry.kind === "folder") {
            const cover = relatedOf(entry, `${readOnly}:${entry.id}`, "cover");

            return (cover && adapter.thumbnail?.(storedAs(cover), options).catch(() => null)) ?? Promise.resolve(null);
        }

        return isVideo(entry)
            ? wait(200 + (hashOf(entry.name) % 400), options.signal)
                  .then(() =>
                      shrink(
                          takenPosters.get(entry.id)?.blob ??
                              (thumbnailSource(frameName(entry, framesOf(entry).current)) as Blob),
                          options.size,
                      ),
                  )
                  .then((blob) => blob && { blob })
            : EPISODE.test(entry.name)
              ? wait(200, options.signal)
                    .then(() => shrink(thumbnailSource("the-harbour-hour.jpg") as Blob, options.size))
                    .then((blob) => blob && { blob })
              : (adapter.thumbnail?.(entry, options) ?? Promise.resolve(null));
    },
    properties: (entry, { signal }) =>
        wait(250 + (hashOf(entry.name) % 500), signal).then(() =>
            propertiesOf(entry, `${readOnly}:${entry.id}`, readOnly),
        ),
    // Saves what's changed with the asset, refusing any value with "fail" in it, to see a save fail.
    updateProperties: (entry, values, { signal }) =>
        wait(400, signal).then(() => {
            const refused = Object.values(values)
                .flat()
                .find((value) => typeof value === "string" && /fail/i.test(value));

            if (refused !== undefined) {
                throw new Error(`The server refused “${refused}”.`);
            }

            const key = `${readOnly}:${entry.id}`;

            savedValues.set(key, { ...savedValues.get(key), ...values });

            // A group's thumbnail is its cover's, so a new one is a change to it, asked for again.
            if (entry.kind === "folder" && "cover" in values) {
                coversChanged.set(key, new Date());
            }
        }),
    // The same changes to several in one go, as a backend saving them in one query does: each list as
    // the asset holds it now, with what's added and without what's taken out. A value with "fail" in it
    // is refused for about half of them, by their names, the rest saved and reported, to see a save
    // refused partway.
    updateManyProperties: async (entries, { values, added, removed }, { signal, onEntryDone }) => {
        await wait(300 + 20 * entries.length, signal);

        const failing = [...Object.values(values), ...Object.values(added)]
            .flat()
            .find((value) => typeof value === "string" && /fail/i.test(value));
        const refused: FileEntry[] = [];
        const lists = [...new Set([...Object.keys(added), ...Object.keys(removed)])];

        entries.forEach((entry) => {
            if (failing !== undefined && hashOf(entry.name) % 2 === 1) {
                refused.push(entry);

                return;
            }

            const key = `${readOnly}:${entry.id}`;
            const now = propertiesOf(entry, key, readOnly).values ?? {};
            const changed = Object.fromEntries(
                lists.map((field) => {
                    const value = now[field];
                    const held: unknown[] = Array.isArray(value) ? value : [];
                    const kept = held.filter((item) => !removed[field]?.includes(item));

                    return [field, [...kept, ...(added[field] ?? []).filter((item) => !kept.includes(item))]];
                }),
            );

            savedValues.set(key, { ...savedValues.get(key), ...values, ...changed });
            onEntryDone(entry);
        });

        if (refused.length > 0) {
            throw new Error(
                refused.length === 1
                    ? `The server refused “${String(failing)}” for “${refused[0].name}”.`
                    : `The server refused “${String(failing)}” for ${refused.length} of them.`,
            );
        }
    },
});

/** Forgets what's kept under a key and, as a group's id is a path here, what's below it. */
const forgetBelow = <V>(kept: Map<string, V>, key: string) => {
    [...kept.keys()]
        .filter((each) => each === key || each.startsWith(`${key}/`))
        .forEach((each) => kept.delete(each));
};

/** Moves what's kept under a key, and below it, to another, as a moved group's ids change here. */
const moveBelow = <V>(kept: Map<string, V>, from: string, to: string) => {
    [...kept]
        .filter(([each]) => each === from || each.startsWith(`${from}/`))
        .forEach(([each, value]) => {
            kept.delete(each);
            kept.set(`${to}${each.slice(from.length)}`, value);
        });
};

/**
 * A media backend whose assets are renamed and deleted: a name is a value kept with the asset, its id
 * staying as a database's would, so what's kept by id follows it. The mock's tree has paths for ids,
 * so it's left as it is, and whatever's made from a name goes on being made from the first one.
 */
/** The levels listed backwards, which the backend keeps, as an app's own API would change their order. */
const reversedLevels = new Set<string>();

/** Turns a level's order around, for an action of the app's, whose `refresh()` then shows it (`media-actions.ts`). */
export const reverseLevel = (id: string) => {
    if (!reversedLevels.delete(id)) {
        reversedLevels.add(id);
    }
};

/** Every group of this site's that may point at an asset: those it started with, and those saved since. */
const siteGroupIds = () =>
    new Set([
        ...Object.keys(GROUPS),
        ...[...savedValues.keys()].filter((key) => key.startsWith("false:")).map((key) => key.slice("false:".length)),
    ]);

/** The asset a group of this site's points at as its cover or its teaser, by its id: the one saved since, or else the one it came with. */
const pointedAt = (groupId: string, field: "cover" | "teaser") => {
    const saved = savedValues.get(`false:${groupId}`);
    const value = saved && field in saved ? saved[field] : GROUPS[groupId]?.[field];

    return isEntry(value) ? value.id : typeof value === "string" ? value : undefined;
};

/**
 * What uses an asset of this site's, or one inside a group of it, in words: a group pointing at it as its
 * cover or its teaser, but for a group going with it. Stock photos are never pointed at.
 */
const usedBy = (entry: FileEntry) => {
    const inside = (id: string) => id === entry.id || id.startsWith(`${entry.id}/`);

    for (const groupId of siteGroupIds()) {
        for (const field of ["cover", "teaser"] as const) {
            const id = pointedAt(groupId, field);

            if (id && inside(id) && !inside(groupId)) {
                const name = storedNames.get(`false:${groupId}`) ?? groupId.slice(groupId.lastIndexOf("/") + 1);

                return `${field} of “${name}”`;
            }
        }
    }

    return undefined;
};

/**
 * What this site's backend has stored, by its library and the SHA-256 of its bytes, for `?dedupe`: the
 * asset's id. Each library keeps its own, as an asset of another can't be shown from the one uploaded into.
 */
const checksums = new Map<string, string>();

const checksumOf = async (file: File) => {
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());

    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

const withMedia = (adapter: FileAdapter, readOnly = false): FileAdapter => {
    const backend = mediaBackend(adapter, readOnly);
    const keyOf = (entry: FileEntry) => `${readOnly}:${entry.id}`;
    const stored = (entry: FileEntry) => storedAs(entry, readOnly);

    const named = (entry: FileEntry): FileEntry => {
        const name = savedValues.get(keyOf(entry))?.name;

        return typeof name === "string" ? { ...entry, name } : entry;
    };

    const list: FileAdapter["list"] = (folderId, options) =>
        backend.list(folderId, options).then((result) => ({ ...result, entries: result.entries.map(named) }));

    // An entry of a folder as listed now, through every page, or nothing once it's gone.
    const listedIn = async (folderId: string, id: string, signal: AbortSignal) => {
        let cursor: string | undefined;

        do {
            const page = await list(folderId, { signal, cursor });
            const found = page.entries.find((entry) => entry.id === id);

            if (found) {
                return found;
            }

            cursor = page.nextCursor;
        } while (cursor !== undefined);

        return undefined;
    };

    // An asset this backend has, as listed now, with what holds it from the top of its kind's tree, its
    // root first, as a backend handing over all of a thing's parents would, which the media manager
    // reads from below the library's root. Nothing once it's gone, or was moved, as ids here are paths.
    const locate = async (id: string, signal: AbortSignal) => {
        const root = Object.keys(siteRoots).find((each) => id.startsWith(`${each}/`));

        if (!root) {
            return undefined;
        }

        const names = id.slice(root.length + 1).split("/");
        const trail: FileEntry[] = [];
        let folderId = root;

        for (const name of names.slice(0, -1)) {
            const group = await listedIn(folderId, childId(folderId, name), signal);

            if (!group) {
                return undefined;
            }

            trail.push(group);
            folderId = group.id;
        }

        const entry = await listedIn(folderId, id, signal);

        return entry && { entry, trail: [{ id: root, name: root.slice(1) }, ...trail] };
    };

    const namedState = (state: AssetState): AssetState =>
        state.status === "ready" && state.entry ? { ...state, entry: named(state.entry) } : state;

    return {
        ...backend,
        list,
        // With `?dedupe`, a file it already has, found by its bytes' checksum wherever it is, is handed
        // back with where it is, rather than stored again, as a shop's backend may do.
        ...(dedupe &&
            !readOnly &&
            backend.upload && {
                upload: async (file: File, folderId: string, options: UploadOptions) => {
                    const sum = `${libraryOf(folderId)}:${await checksumOf(file)}`;
                    const had = checksums.get(sum);
                    const found = had === undefined ? undefined : await locate(had, options.signal);

                    if (found) {
                        options.onProgress(file.size, file.size);

                        return { entry: found.entry, existing: true, trail: found.trail };
                    }

                    const sent = await backend.upload?.(file, folderId, options);
                    const entry = sent && ("entry" in sent ? sent.entry : sent);

                    if (entry) {
                        checksums.set(sum, entry.id);
                    }

                    return sent;
                },
            }),
        // Found by the names the tree has, as this mock walks it, shown by those saved since.
        search: (rootId, query, options) =>
            backend.search?.(rootId, query, options).then((result) => ({
                ...result,
                matches: result.matches.map((match) => ({
                    ...match,
                    entry: named(match.entry),
                    trail: match.trail.map((group) => named({ ...group, kind: "folder" })),
                })),
            })) ?? Promise.resolve({ matches: [] }),
        process: (entry, values, options) => backend.process?.(stored(entry), values, options) ?? Promise.resolve(),
        // The asset keeps the name it has here, whatever the new file is called.
        replace: async (entry, file, options) => {
            const replaced = await backend.replace?.(stored(entry), file, options);

            return replaced && named(replaced);
        },
        uploadPart: async (entry, part, file, options) => {
            const now = await backend.uploadPart?.(stored(entry), part, file, options);

            return now && named(now);
        },
        content: (entry, options) =>
            backend.content?.(stored(entry), options) ?? Promise.reject(new Error("No contents here.")),
        thumbnail: (entry, options) => backend.thumbnail?.(stored(entry), options) ?? Promise.resolve(null),
        properties: (entry, options) =>
            backend.properties?.(stored(entry), options) ?? Promise.resolve({ values: {} }),
        // A name goes with the rest, refusing none at all, kept over the one the tree has from then on.
        updateProperties: async (entry, values, options) => {
            if (typeof values.name === "string" && !values.name.trim()) {
                throw new Error("An asset needs a name.");
            }

            const given = stored(entry);

            await backend.updateProperties?.(given, values, options);

            if (typeof values.name === "string") {
                storedNames.set(keyOf(entry), given.name);
            }
        },
        // Each reported as the app listed it, its name being what it's called here.
        updateManyProperties: (entries, changes, options) => {
            const given = new Map(entries.map((entry) => [entry.id, entry]));

            return (
                backend.updateManyProperties?.(entries.map(stored), changes, {
                    ...options,
                    onEntryDone: (entry) => options.onEntryDone(given.get(entry.id) ?? entry),
                }) ?? Promise.resolve()
            );
        },
        // A group made from what the library's form held, its name for the tree and the rest kept with
        // it, refusing a name with "fail" in it by the field, as a Laravel validation error does.
        createGroup: async (parentId, values, options) => {
            const name = String(values.name ?? "").trim();

            if (/fail/i.test(name)) {
                throw Object.assign(new Error("The given data was invalid."), {
                    errors: { name: [`The server refused “${name}”.`] },
                });
            }

            const made = await backend.createFolder?.(parentId, name, options);

            if (!made) {
                throw new Error("Groups can't be made here.");
            }

            const { name: _named, ...rest } = values;

            savedValues.set(keyOf(made), rest as PropertyValues);

            return listedEntry(made, readOnly);
        },
        // What it holds now, kept with it, its id staying, and its name a value as any asset's is.
        updateGroup: async (group, values, options) => {
            const name = String(values.name ?? group.name).trim();

            if (/fail/i.test(name)) {
                throw Object.assign(new Error("The given data was invalid."), {
                    errors: { name: [`The server refused “${name}”.`] },
                });
            }

            await wait(400, options.signal);

            const given = stored(group);

            const coverId = (value: unknown) => (isEntry(value) ? value.id : "");
            const changed =
                coverId(values.cover) !== coverId(relatedOf(group, keyOf(group), "cover")) ? new Date() : undefined;

            // What the form holds is all the group has now, so a cover or a teaser it left out is gone,
            // rather than the one the group came with.
            savedValues.set(keyOf(group), {
                ...savedValues.get(keyOf(group)),
                cover: undefined,
                teaser: undefined,
                ...values,
                name,
            } as PropertyValues);
            storedNames.set(keyOf(group), given.name);

            if (changed) {
                coversChanged.set(keyOf(group), changed);
            }

            return listedEntry({ ...group, name }, readOnly);
        },
        // What's kept of it goes with it, and of all that's in a group, as ids here are paths, and it's
        // handed back as listed, so what's selected of it keeps its delivery. Into another library, a
        // picture's sizes are made again there, and an asset a group points at, as its cover or its teaser,
        // or a group holding one, is refused, and nothing sent with it goes, as those are only looked for in
        // the library they're in.
        move: async (entries, targetId, options) => {
            const leaving = entries.filter(({ id }) => libraryOf(id) !== libraryOf(targetId));
            const held = leaving.find(usedBy);

            if (held) {
                const use = `${held.kind === "folder" ? "holds" : "is"} the ${usedBy(held)}`;

                await wait(400, options.signal);

                throw new Error(`“${held.name}” ${use}, so it has to stay in its library.`);
            }

            const given = new Map(entries.map((entry) => [entry.id, entry]));
            const settled = new Map<string, FileEntry>();

            // As each is there, so one stopped partway leaves nothing of those that went behind.
            const settle = ({ id }: FileEntry, moved: FileEntry) => {
                moveBelow(savedValues, `${readOnly}:${id}`, `${readOnly}:${moved.id}`);
                moveBelow(storedNames, `${readOnly}:${id}`, `${readOnly}:${moved.id}`);
                moveBelow(coversChanged, `${readOnly}:${id}`, `${readOnly}:${moved.id}`);
                moveBelow(uploads, id, moved.id);
                moveBelow(audioJobs, id, moved.id);
                moveBelow(takenPosters, id, moved.id);
                moveBelow(addedTracks, id, moved.id);
                moveBelow(trackJobs, id, moved.id);
                // Found again by its bytes where it is now, in the library it's in now.
                [...checksums]
                    .filter(([, each]) => each === id || each.startsWith(`${id}/`))
                    .forEach(([sum, each]) => {
                        checksums.delete(sum);
                        checksums.set(
                            `${libraryOf(moved.id)}${sum.slice(sum.indexOf(":"))}`,
                            `${moved.id}${each.slice(id.length)}`,
                        );
                    });
                Object.keys(GROUPS)
                    .filter((each) => each === id || each.startsWith(`${id}/`))
                    .forEach((each) => {
                        GROUPS[`${moved.id}${each.slice(id.length)}`] = GROUPS[each];
                        delete GROUPS[each];
                    });

                // A vector picture is one file at any size, so there's nothing to make of it.
                if (libraryOf(id) !== libraryOf(moved.id) && isImage(moved) && moved.mimeType !== "image/svg+xml") {
                    const before = uploads.get(moved.id);

                    uploads.set(moved.id, {
                        values: { ...before?.values, responsive: true },
                        at: Date.now(),
                        again: before?.again,
                        moved: true,
                    });
                }

                const now = named(moved.kind === "file" ? listedAs(moved) : moved);

                settled.set(id, now);

                return now;
            };

            const result = await backend.move?.(entries.map(stored), targetId, {
                ...options,
                onEntryDone: (entry, made) =>
                    options.onEntryDone(given.get(entry.id) ?? entry, made && settle(entry, made)),
            });

            return (
                result && {
                    entries: result.entries.map(
                        (moved, index) => settled.get(entries[index].id) ?? settle(entries[index], moved),
                    ),
                }
            );
        },
        // What it can, in one go, each reported gone, and what's kept of it with it, and of all that's in a
        // group, as a file uploaded or a group made later under its name gets its id. An asset a group points
        // at, as its cover or its teaser, or a group holding one, is refused, as a site's backend keeps what's
        // in use, naming what uses it, the rest going all the same.
        delete: async (entries, options) => {
            const refusals = entries.flatMap((entry) => {
                const user = usedBy(entry);

                return user ? [{ entry, user }] : [];
            });
            const deletable = entries.filter((entry) => !refusals.some((refusal) => refusal.entry === entry));

            if (deletable.length > 0) {
                await backend.delete?.(deletable.map(stored), { signal: options.signal, onEntryDone: () => {} });
            }

            deletable.forEach((entry) => {
                forgetBelow(savedValues, keyOf(entry));
                forgetBelow(storedNames, keyOf(entry));
                forgetBelow(coversChanged, keyOf(entry));
                forgetBelow(uploads, entry.id);
                forgetBelow(audioJobs, entry.id);
                forgetBelow(takenPosters, entry.id);
                forgetBelow(addedTracks, entry.id);
                forgetBelow(trackJobs, entry.id);
                Object.keys(GROUPS)
                    .filter((id) => id === entry.id || id.startsWith(`${entry.id}/`))
                    .forEach((id) => delete GROUPS[id]);
                options.onEntryDone(entry);
            });

            if (refusals.length > 0) {
                const [{ entry, user }] = refusals;

                throw new Error(
                    refusals.length === 1
                        ? `“${entry.name}” is in use, as the ${user}.`
                        : `${refusals.length} of them are in use, as covers or teasers of groups.`,
                );
            }
        },
        ...(backend.processing && {
            processing: (entries: FileEntry[], options: { signal: AbortSignal }) =>
                backend.processing?.(entries.map(stored), options).then((states) =>
                    Object.fromEntries(Object.entries(states).map(([id, state]) => [id, namedState(state)])),
                ) ?? Promise.resolve({}),
        }),
        ...(backend.watchProcessing && {
            watchProcessing: (entries: FileEntry[], onChange: (id: string, state: AssetState) => void) =>
                backend.watchProcessing?.(entries.map(stored), (id, state) => onChange(id, namedState(state))) ??
                (() => {}),
        }),
    };
};

/** This site's backend: images, videos (delivered by HLS), audio and documents, a root a kind. */
export const siteMediaAdapter = withMedia(siteAdapter);

/** The same, saving Edit fields… one asset at a time, as a backend without a call for several would. */
export const siteMediaAdapterOneByOne: FileAdapter = { ...siteMediaAdapter, updateManyProperties: undefined };

/** A stock library's backend, another one, read-only. */
export const stockMediaAdapter = withMedia(stockAdapter, true);

/**
 * What this site's backend says of a video's upload form before anything is sent, as its plan stops
 * short of the largest quality: a refusal naming the field, as a Laravel validation error does.
 */
export const checkVideoUpload = async (values: { qualities?: string[] }, signal: AbortSignal) => {
    await wait(300, signal);

    if (values.qualities?.includes("2160p")) {
        throw Object.assign(new Error("The given data was invalid."), {
            errors: { qualities: ["This site's plan stops at 1080p."] },
        });
    }
};
