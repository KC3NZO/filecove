# Changelog

filecove follows [semantic versioning](https://semver.org). Below 1.0, a minor version (0.2.0) may change the API; a patch (0.1.1) never does.

## Unreleased

- `MediaManager`, while browsed: several selected as in a file manager (click, Ctrl or ⌘, Shift, Ctrl+A, a long-press on touch), a selection bar with Move to… and Delete for all of them, and dragging what's selected onto a group or a step of the path to move it there, by mouse or touch; `disableDrag` turns dragging off.
- The adapter's `delete` is handed `onEntryDone` (`DeleteOptions`), to report each entry as it's deleted, so one refused partway says what went: the media manager names what's left, and both components try only that again. Code calling an adapter's `delete` itself passes it too.
- `MediaManagerLocaleText` has the keys the media manager already showed from the file manager's text (`delete`, `deleteTitle`, `moveTitle`, `searchFailed`, the transfer panel's…), so a translation reaches them, and new ones (`mediaMoveTo`, `mediaMoveAllHere`, `mediaDeleteWarning`, `mediaNotDeleted`).
- `fmClasses.mediaSelectionBar`; the media manager's options carry `data-dragged` and `data-drop-target`.
- The adapter's `upload` may resolve with an `UploadResult` (`{ entry, existing?, trail? }`) in place of the entry, for a backend that hands back a file it already had, as one matching uploads by checksum does, or that put it in another group. The media manager and `MediaPicker` say "“front.jpg” is already in the library, in Schneider / Contactors", select it while picking, and offer to show it, where it used to vanish after its tile had waited 10 seconds for it. The upload panel's row says "Already there" and where it is. Code calling an adapter's `upload` itself reads either shape.
- `MediaPicker` takes `allowCreateGroups`, for New group in its header where the library's `createGroups` allows one, through its `groupForm` or a name; the picker goes into the group once it's made, so the next upload lands there.
- `--fm-panel-gap` and `--fm-panel-radius` set the space between the window's panels and their corners (6px, and three of `--fm-radius`), for all three components; at 0 the panels sit edge to edge, square, for a look with lines between the parts (see "Lines instead of tone" in `docs/customizing.md`).
- Filters beside the media manager's search: a library's `filterForm(group)` (a `MediaFilterForm`, with `defaults` as nothing set, `ready`, `count` and `chips`), shown in a card dropping from the header's Filters button over the results, in `MediaPicker` too, and the filters set as chips under the header (`MediaFilterChip`, each removing its filter), while the form names them. What it holds goes to the adapter's `search` as `SearchOptions.filters`, from the open level down, with an empty `query` while only filters are set. They're part of the search, not of its field, which shows only when it's opened or something's typed: `MediaSearch` takes `filters`, `apiRef.search(query, filters)` sets them, closing the field clears only what's typed, going to another level or library and `apiRef.closeSearch()` clear them, and `slots.noResults` is handed them.
- `filtersVariant="dialog"` on `MediaManager` and `MediaPicker` shows a library's filters in a dialog over the whole component in place of the card, for a form too big for it, such as rules of a field, an operator and a value: what's changed applies with its Apply, and Cancel leaves the filters as they were. A form's own `variant` (`MediaFiltersVariant`) comes first.
- The media manager's search field opens out of its button, and the name fades back as it closes; none of it, nor the filters' card and chips, moves for someone whose system asks for reduced motion.
- Replace file in the media manager's asset view, through the adapter's new optional `replace(entry, file, { signal, onProgress, values })` (`ReplaceOptions`): a new file in an asset's place, its id, properties and picks staying, checked against the library's `acceptUploads`, with its `uploadForm` asked first, now handed the asset it replaces (`uploadForm(files, replacing)`, `MediaUploadFormParams.replacing`). It runs in the upload panel as an upload does, the asset's tile and view saying "Replacing the file" meanwhile, and its processing is followed afresh once it's in.
- `fmClasses.mediaFiltersButton`, `fmClasses.mediaFilters`, `fmClasses.mediaFiltersDialog` and `fmClasses.mediaFilterChips`.
- New text: `uploadAlreadyThere`, `mediaUploadExisting`, `mediaUploadElsewhere`, `mediaInNewGroup`, `mediaFilters`, `mediaFiltersSet`, `mediaFiltersApplied`, `mediaRemoveFilter`, `mediaClearFilters`, `mediaFiltersHeld`, `mediaApplyFilters`, `uploadReplacingWith`, `uploadReplacedWith`, `mediaReplaceFile`, `mediaReplaceTitle`, `mediaReplaceRefusedTitle`, `mediaReplaceNewFile`, `mediaReplace`, `mediaReplacing`, `mediaReplaceDone`.

## 0.1.0 (2026-11-12)

The first release.

- `FileManager`: a file manager over any backend, through an adapter whose optional members switch features on: sections, list and grid views, sorting and zoom, the folder search and search everywhere, drag and drop, copy and move in the background (between backends too), uploads of files and folders, downloads, a preview with previewers of your own, a properties panel with editable fields, a trash, undo and redo, permissions, keyboard navigation, screen reader support and right to left.
- `MediaManager`: libraries of pictures, videos, audio and documents, with groups, picking with forms of your own, uploads, processing and the backend's errors per pick.
- `MediaPicker`, `MediaPicture`, `MediaTile`, `MediaRow`, `MediaFields` and `PropertyDefinition`s for fields and properties of your own.
- Theming with `--fm-*` custom properties, two stylesheets (`styles.css`, `styles.layer.css`), stable class names (`fmClasses`), `slots`, `slotProps` and `headerActions`.
- Material icons in five styles (`filecove/icons/<style>`), and `IconProvider`.
- English text (`enUS`), replaceable through `localeText`.
- Documentation in `docs/`, shipped in the package.

Known limits: type declarations need TypeScript's `moduleResolution: "bundler"`; browsers from Chrome 123, Safari 17.5 and Firefox 120.
