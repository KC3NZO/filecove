import type { FileManagerLimits } from "../src";

// The playground's switches, read from the URL once, and combined as needed (`?rtl&locale=ar-EG`).
const params = new URLSearchParams(window.location.search);

/** `?single`: the file manager with one section, whose folders fill the sidebar. */
export const single = params.has("single");

/**
 * `?uncontrolled`: the file manager keeps its location, view settings and selection itself. By
 * default the playground keeps them: the location in the URL's hash, so a reload or the browser's
 * back button follows it, and the view settings in local storage. Uncontrolled, those only set where
 * it starts (the `default…` props), and the footer still shows the selection it's told.
 */
export const uncontrolled = params.has("uncontrolled");

/**
 * `?rtl`: the page right to left with nothing but `dir="rtl"` on `<html>`, which is all the file
 * manager asks of a page.
 */
export const rtl = params.has("rtl");

/**
 * `?locale=ar-EG`: the file manager's `locale`, for its numbers, sizes, dates and the order of
 * names. Its text stays English, since the playground has no translation.
 */
export const locale = params.get("locale") || undefined;

/**
 * `?downloadUrls`: the media bucket hands some files over to download as URLs on another origin, as
 * a bucket's signed links would be, to see how the file manager saves those. `release-1.0.0.zip` is
 * a GitHub archive, sent as an attachment, so a tab opens and closes as the browser saves it;
 * `intro.webm` is MDN's sample, which isn't, so it plays in that tab; and `walkthrough.mp4` comes
 * after 7 s, too late for the browser to open a tab on its own, so it waits in the download panel
 * for a click. They need the network.
 */
export const downloadUrls = params.has("downloadUrls");

/**
 * `?relistAfter=30000`: the file manager's and the media manager's `relistAfter`, how old a folder's,
 * a library's or a group's listing may be, in ms, before opening it lists it again;
 * `?relistAfter=Infinity` never does. Every time when left out. The file manager's footer's "Change
 * elsewhere" adds a file the file manager isn't told of, to see it.
 */
const relistParam = params.get("relistAfter");

export const relistAfter =
    relistParam !== null && !Number.isNaN(Number(relistParam)) ? Number(relistParam) : undefined;

/**
 * `?limits=uploads:1,thumbnails:2`: the file manager's and the media manager's `limits`, each
 * `key:number` of `FileManagerLimits` (`uploads`, `downloads`, `transfers`, `thumbnails`,
 * `keptThumbnails`, `keptEntries`, `undoSteps`, `searchDelay`), `Infinity` for no limit, the media
 * manager taking those of `MediaManagerLimits`. The defaults when left out.
 * One upload or copy at a time shows the rest waiting in their panels, `keptEntries:0` drops every
 * listing once nothing shows it, so a folder opened again is listed afresh, and `undoSteps:1` keeps
 * only the last change to undo, as GNOME Files does.
 */
export const limits: FileManagerLimits | undefined = params.has("limits")
    ? Object.fromEntries(
          (params.get("limits") ?? "")
              .split(",")
              .map((pair) => pair.split(":"))
              .filter(([key, value]) => key && value && !Number.isNaN(Number(value)))
              .map(([key, value]) => [key.trim(), Number(value)]),
      )
    : undefined;

/**
 * `?huge`: API service also has `huge`, a folder of 200,000 files, too many for the list to be laid
 * out whole, as browsers cap an element's height, so it's squeezed (see "Lists too tall for the
 * browser" in `virtualization.md`). The server lists 50,000 entries a page meanwhile, so it comes
 * in seconds.
 */
export const huge = params.has("huge");

/**
 * `?lateSections`: the sections come 3 s after the page opens, as an app getting them from its
 * server would, to see the file manager with none meanwhile. Not with `?single`, which has its one.
 */
export const lateSections = params.has("lateSections");

/**
 * `?media`: the media manager in place of the file manager, choosing from the libraries in
 * `mocks/mock-media.ts`; with `?single`, from Images alone. What's chosen shows in the footer.
 */
export const media = params.has("media");

/**
 * `?media&many`: Images holds 10,000 pictures, to see the grid render only the tiles in or near view
 * (see "The media grid" in `virtualization.md`).
 */
export const manyMedia = media && params.has("many");

/** `?media&multiple`: several files can be chosen at once. */
export const multiple = params.has("multiple");

/** `?media&multiple&max=5`: the media manager's `maxChoices`, as many as can be selected at once. */
const maxParam = params.get("max");

export const maxChoices = maxParam !== null && !Number.isNaN(Number(maxParam)) ? Number(maxParam) : undefined;

/** `?media&multiple&oneVideo`: the media manager's `canSelect`, with one video at most among the picks. */
export const oneVideo = params.has("oneVideo");

/** `?media&selectGroups`: the media manager's and the picker's `selectGroups`, a group having a check of its own. */
export const selectGroups = params.has("selectGroups");

/**
 * `?media&selectGroups&oneGroup`: the gallery's `MediaPicker` takes `canSelect`, with one group at most
 * among its picks, the others saying why.
 */
export const oneGroup = params.has("oneGroup");

/**
 * `?media&multiple&selectGroups&noOverlap`: `canSelect` on the media manager and the gallery's `MediaPicker`
 * refuses what's inside a group picked, and a group with a pick inside it.
 */
export const noOverlap = params.has("noOverlap");

/**
 * `?media&browse`: none of `onChoose`, `value` and `onChange`, so the media manager is a library to look
 * through and manage, without Choose: several selected as in a file manager, their fields changed, moved,
 * deleted and dragged together from the selection bar.
 */
export const browse = params.has("browse");

/** `?media&browse&noDrag`: the media manager's `disableDrag`, so what's selected is only moved by Move to…. */
export const noDrag = params.has("noDrag");

/**
 * `?media&browse&oneByOne`: the site's adapter without `updateManyProperties`, so Edit fields… saves each
 * selected asset through `updateProperties`, a few at a time, reading a list's items first.
 */
export const oneByOne = params.has("oneByOne");

/**
 * `?media&filtersDialog`: the media manager's and the pickers' `filtersVariant` `"dialog"`, so a library's
 * filters open in a dialog over the component, applied with its Apply, in place of the card over the results.
 */
export const filtersDialog = params.has("filtersDialog");

/**
 * `?media&live`: no `onChoose`, so there's no Choose, and the app takes the picks as they change, as
 * for a field in a form of its own, saved by its own button. The footer shows them.
 */
export const live = params.has("live");

/**
 * `?media&push`: the media backend pushes how its assets' processing stands (`watchProcessing`, a
 * timer standing in for a socket) rather than being polled for it (`processing`).
 */
export const push = params.has("push");

/**
 * `?media&dedupe`: the media backend finds uploads by their checksum, as a shop's backend may, and
 * hands back a file it already has, wherever it is, rather than storing it again: upload a picture,
 * then the same one into another group, to see "already in the library".
 */
export const dedupe = media && params.has("dedupe");

/**
 * `?slots`: the file manager and the media manager with parts of the playground's own, as an app
 * would add them (`playground/slots.tsx`): the header's New folder, Upload files and Share buttons
 * (`headerActions`), an empty folder offering to upload into it and a storage meter under the
 * sidebar's tree (`slots`), dotfiles in italics by a class of each entry's (`slotProps.entry`), and
 * an empty library or group offering to upload into it.
 */
export const slots = params.has("slots");

/**
 * `?icons=rounded`: the Material icons' style, `filled`, `outlined` (the default), `rounded`, `sharp`
 * or `two-tone`, given to `IconProvider` as an app would, from the package's `icons/<style>`.
 */
export const iconStyle = params.get("icons") || undefined;

/**
 * `?plainIcons`: `IconProvider`'s `typeIcons` off, so files and folders keep the icon set's plain
 * icons and `@react-symbols/icons` is never loaded, as for an app whose look is monochrome.
 */
export const plainIcons = params.has("plainIcons");

/**
 * `?lines`: the parts set apart by lines rather than tone, as an admin's flat look would have them:
 * the panels edge to edge and square (`--fm-panel-gap`, `--fm-panel-radius`), one tone for the
 * window and the panels, and lines drawn on the parts' stable class names (`playground/styles/theme.css`).
 */
export const lines = params.has("lines");
