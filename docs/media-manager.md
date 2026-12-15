# Media manager

`MediaManager` is for looking through media and choosing from it, as a CMS's media library is: libraries of pictures, videos, audio or documents, each shown in its own way, searched, opened, uploaded into, and picked from. `MediaPicker` is one library to find, or upload, an asset in, for a field pointing at one. Both use the same adapter as `FileManager`.

The media manager hardcodes nothing about what an asset is: which fields it shows, what's filled in when it's picked or uploaded, and how it plays are all yours, defined in code.

## Libraries

Each library is a `MediaSection` holding **one kind** of asset, rooted at a folder its adapter lists:

```tsx
import { MediaManager } from "filecove";
import type { MediaSectionGroup } from "filecove";
import "filecove/styles.css";

const libraries: MediaSectionGroup[] = [
    {
        id: "site",
        title: "This site",
        sections: [
            { id: "images", label: "Images", kind: "image", rootId: "/images", acceptUploads: "image/*" },
            { id: "videos", label: "Videos", kind: "video", rootId: "/videos", acceptUploads: "video/*" },
            { id: "audio", label: "Audio", kind: "audio", rootId: "/audio" },
            { id: "docs", label: "Documents", kind: "document", rootId: "/documents", layouts: ["list"] },
        ],
    },
];

<div style={{ height: 640 }}>
    <MediaManager adapter={adapter} sections={libraries} />
</div>;
```

- **`kind`** (`"image"`, `"video"`, `"audio"`, `"document"`) sets the tiles' shape (pictures square, videos 16:9, documents 3:4) and how it's shown by default. The media manager trusts the listing and never sorts files into kinds itself, so list only that kind under the root.
- **`layouts`**: `["grid"]`, `["list"]`, or both, the first as it starts, with a button switching. Without it, audio shows as rows and the rest as tiles.
- **`adapter`**: a library's own backend, or the media manager's. A stock photo library on another service sits beside your own.
- **`readOnly`**, **`acceptUploads`**: as a file manager's section.
- A single library can be passed as `section` instead of `sections`.

Assets are listed `FileEntry`s. What your backend delivers them by (a CDN URL, a `srcset`, an HLS manifest, a poster) goes in `FileEntry.meta`, which the media manager carries without reading and hands back with what's picked. Fill `media` (`width`, `height`, `duration`) for the tiles to show dimensions and lengths.

## Browsing or picking

With none of `value`, `defaultValue`, `onChange` and `onChoose`, it's for browsing. Any of them turns on picking: a selected column beside the library, and Choose.

```tsx
import type { MediaChoice } from "filecove";

<MediaManager
    adapter={adapter}
    sections={[images, videos]}
    multiple
    maxChoices={6}
    onChoose={(choices: MediaChoice[]) => {
        saveCarousel(choices.map((choice) => ({ library: choice.section.id, id: choice.asset.id, ...choice.values })));
    }}
/>;
```

Each `MediaChoice` has the `asset` as listed (`meta` and all), its `section`, the `values` your pick form holds for it, and its `trail` (the groups it's in). Ids are only unique within an adapter, so **store a pick's `section.id` with its `asset.id`** to find it again.

- **One at a time** by default; `multiple` adds and removes with each click, and Shift selects a range. What's selected in one library stays as another is shown, so one pick can span libraries (a carousel of pictures and videos). Pass only the libraries of the kinds you take.
- **The order** set in the selected column (drag, or Space and the arrow keys) is the order `onChoose` hands over.
- **`maxChoices`** limits how many, across libraries, with `multiple`.
- **`canSelect(asset, section, choices, trail)`** is your rule beside what's picked, returning `true`, `false` or why not: "one video at most". A library's own **`selectable(entry)`** is for rules of its backend, "licence expired". An asset has to pass both.
- **`defaultValue`** starts from an existing pick, such as a carousel being edited; **`value`** and **`onChange`** keep it in your state, for a field in your own form saved by your own button. Without `onChoose`, there's no Choose button.

## Managing several at once

While it's only browsed, as a library screen of your app is, what's selected is for acting on in place, as in a file manager:

- **Selecting**: a click selects one, Ctrl or ⌘ adds or takes one out, Shift selects a range, Ctrl+A selects all that's shown, and Escape clears. A click still goes into a group, so a group is selected with those keys, or by the check it shows as the pointer is over it. On a touch screen, a long-press starts selecting, and every tap then adds or takes out.
- **The selection bar** at the library's foot says how many, with Select all, **Edit fields…** (below), **Move to…** (the adapter's `move`, the library's levels to pick from, and above them the other libraries that take the items, see [Moving between libraries](#moving-between-libraries)) and **Delete** (the adapter's `delete`, asked about first, in place). Delete or Backspace asks too. Each shows only when every item selected allows it.
- **Dragging** what's selected, or the item grabbed, onto a group, or onto a step of the path above, moves it there; a drag resting on a group goes into it, where it can be dropped anywhere. Dropped on a library in the list of libraries, it goes into that library's root, where it takes the items, and a drag resting there opens the library, to drop it there or in one of its groups. On a touch screen, it's a long-press and moving on. Pass **`disableDrag`** to turn dragging off, leaving Move to….
- What's selected is the level's: going elsewhere clears it. Your header `actions` get it as `choices`.
- When your backend refuses some of a delete, report what went with `onEntryDone` and reject saying why (see [the adapter's `delete`](adapter.md#delete)): what went is gone at once, the rest are named under your message, and Delete tries only them again.

**Resolve your adapter's `move` with the entries as they now are** (`{ entries }`, or each through `onEntryDone(entry, made)`; see [Copying, moving, the trash and undo](copy-move-trash-undo.md)). It's how a pick follows its asset to where it went: without them, a pick of an asset moved, or in a group moved, is taken out, as its id may have changed, and a warning says so in development.

Once a move is done, a notice over the library says where the items went, with **Show** to go there; the user stays where they were.

### Moving between libraries

A photo uploaded into Images that belongs in Product images can be moved there, by Move to… or by dragging, keeping its id, its properties and where it's used as far as your backend keeps them. It's your adapter's `move` with the other library's `rootId`, or a group in it, as `targetId`; nothing is downloaded or uploaded.

- **A library takes from every other of its `kind` served by the same adapter object**, unless either is `readOnly`. Another kind, or another adapter, is never taken, so libraries that should exchange items have to share one adapter object rather than each having its own.
- **`importFrom`** narrows it, by library id, as a [section's does](sections.md):

```tsx
{ id: "logos", label: "Logos", kind: "image", rootId: "logos", importFrom: false }                     // from nowhere else
{ id: "products", label: "Product images", kind: "image", rootId: "products", importFrom: { allow: ["images"] } }
```

- **Groups** go along with everything in them, where the library's `createGroups` doesn't say no at that level.
- **`acceptUploads` isn't asked**, as it's about files from outside. Refuse what can't go by rejecting with an `Error`, whose message shows in the panel, everything that didn't go staying where it was.
- **Ids have to be unique across the libraries of an adapter**, as `targetId` is all that says which one an item goes into. Put the library in the id of each root and group when your backend's own could repeat (`product_images:42`).
- **Resolve with each entry as the new library lists it.** With `processing` set, as when its sizes are made again there, it's followed there until it's done.
- **A pick of it becomes one of the new library**, its values kept, and that library's `pickForm`, if it has one, then judges them.

While the media manager takes picks, the selection is what's picked, and moving, deleting and changing fields stay one at a time, in an asset's view.

### Edit fields…

Edit fields… changes the same fields of everything selected at once, such as setting the type "Wiring" on 30 drawings, or adding the tag "German" to 50 datasheets. It shows your [properties](#properties) that are `editable`, those every one of them has (an album's and a track's may differ), each unticked and left as each item has it. Beside each it says what they hold now: the value they share, "Not set", or "Mixed".

- **Ticking a field** changes it, to the same value for all of them; one left empty clears it.
- **A list** (`multiple`, such as tags) is changed one of three ways: **Add** puts its items in each one's list, keeping what's there; **Remove** takes them out; **Replace all** puts them in place of each one's list.
- **Save** saves only the fields ticked. Done, what's selected stays selected, to go on with.
- **Which fields**: every `editable` property with an editor (its type's, or your `renderEdit`) is offered, unless it says `editMany: false`, as a name usually should, since every asset's is its own. One drawn by `render` alone (a poster picked among a video's frames) is offered only with `editMany: true`. Their `render` and `renderEdit` are handed `entries`, the items being changed, with `entry` standing in for them (no id).
- **Saving** goes to the adapter's `updateManyProperties(entries, changes, options)`, once for all of them, when it has one; otherwise each item goes through `updateProperties`, four at a time, with each list as that item's is now, read from `properties` first (see [the adapter's `updateManyProperties`](adapter.md#updatemanyproperties)).
- **Refused for some**: report each item as it's saved with `onEntryDone` and reject saying why; what was saved is kept, the rest are named under your message, and Save tries only them again.
- To say what they hold now, it asks `properties` of each item, four at a time, for up to 100 of them; for more, it says nothing beside the fields.

## Groups

A library can hold groups inside each other, as your backend keeps them: collections, albums, series, seasons. A group is an entry of `kind: "folder"`, listed with `list` one level at a time, so groups need nothing new in the adapter; a library listing no folders is flat.

A click goes into a group; the header shows the path walked, any part of which goes back. The component never knows what a group means: what one has of its own (a cover, a description, a teaser) is yours, in its properties, its form and how you draw it.

- **`renderGroup`** draws a group's tile, as `renderAsset` does an asset's.
- **`groupHeader(group, section)`** draws what you like above an open group's contents: its cover, its description, a trailer.
- **`createGroups`** (`true`, or a function of the parent group) shows New group, made with the adapter's `createFolder` from a name, or from **`groupForm`** with the adapter's `createGroup`. `groupForm` with `updateGroup` gives a group's details an Edit. Folders uploaded are made groups by the same rules (see "Folders as groups").
- **`selectGroups`** lets groups be picked as assets are, a whole album; `onChoose` hands the group back for your backend to expand.

## Searching and filtering

The header's search (or Ctrl+F) looks from the open level down. With the adapter's `search`, it asks your backend, with the open group's id as `rootId`, a moment after the typing stops, and shows the matches in your order, each found below the level saying which group it's in; groups may be among them. Without `search`, it filters the open level by name.

**Filters** narrow it by what your assets are, beside the name: "certificates in German", "only the pictures we may use commercially". A library's `filterForm` is a form as its other forms are, so its fields can follow each other, and `MediaFields` draws them from the same definitions properties use. Its `chips` name what's set, for the chips under the header:

```tsx
import { MediaFields } from "filecove";
import type { MediaFilterForm, MediaSection } from "filecove";

const TYPES = { datasheet: "Datasheet", certificate: "Certificate" };
const LANGUAGES = { en: "English", de: "German" };

const documentFilters: MediaFilterForm = {
    defaults: { languages: [] },   // nothing set
    render: (form) => (
        <MediaFields
            {...form}
            groups={[
                {
                    id: "filters",
                    properties: [
                        { field: "type", label: "Type", type: "string", options: [
                            { value: "datasheet", label: "Datasheet" },
                            { value: "certificate", label: "Certificate" },
                        ] },
                        { field: "languages", label: "Language", type: "string", multiple: true, options: [
                            { value: "en", label: "English" },
                            { value: "de", label: "German" },
                        ] },
                    ],
                },
            ]}
        />
    ),
    // One chip a filter, or a value of a list; each says what the form holds without it.
    chips: ({ values }) => [
        ...(values.type
            ? [{ key: "type", label: TYPES[values.type as keyof typeof TYPES], remove: ({ type, ...rest }) => rest }]
            : []),
        ...(values.languages as string[]).map((language) => ({
            key: `language/${language}`,
            label: LANGUAGES[language as keyof typeof LANGUAGES],
            remove: (current) => ({
                ...current,
                languages: (current.languages as string[]).filter((each) => each !== language),
            }),
        })),
    ],
};

const docs: MediaSection = {
    id: "docs", label: "Documents", kind: "document", rootId: "/documents",
    filterForm: () => documentFilters,
};
```

- **The Filters button** shows beside the search's where the library has a form and the adapter has `search`, with how many are set in a badge. It opens the form in a card dropping from it over the results, which change behind it. Changes apply as typing does, a moment after the last, so there's nothing to submit; Clear all puts them back to `defaults`, and a press outside the card, Escape or the button folds it away, keeping them. The card is drawn inside the component, not portaled out, so a picker in your own modal dialog keeps the focus.
- **A dialog instead of the card**: pass `filtersVariant="dialog"` (on `MediaManager` or `MediaPicker`) for the form in a dialog over the whole component, wider than the card (36rem; make it wider through `.fm-media-filters-dialog`), the rest of the component out of reach while it's open. It's for a form too big for a card, such as rules of a field, an operator and a value, or one whose half-finished changes shouldn't search: what's changed in it applies only with its **Apply**, held back while `ready` says no, with why beside it; Clear all clears what it holds; Cancel, Escape or a press around it leaves the filters as they were. A form that needs one way wherever it's used says so itself, `variant: "dialog"` on the `MediaFilterForm`, which comes before the prop. The dialog is drawn inside the component too, covering it rather than the page.
- **`chips(state)`** names the filters set, each as `{ key, label, remove }`, `remove` being what the form holds without it. They show as chips in a row under the header while any is set, each removing its filter when pressed, beside Clear all, so what narrows the results shows with the card folded away. Without `chips`, only the badge says how many are set, as the media manager can't read your values.
- **They go to `search` as `options.filters`**, what the form holds, by your keys, and the results are what your backend finds from the open level down that they let through. With a filter set and nothing typed, `search` is called with an empty `query`: return everything below the root the filters let through. What they mean is your backend's; the media manager never reads them. Return groups only if your filters can say something about them.
- **`defaults` are nothing set.** The badge counts your `chips`, or without them the fields whose values differ from their defaults, an empty text or list counting as nothing, so give a checkbox's default as `false`. `count(state)` counts them yourself instead.
- **`ready(state)`** holds what's set back until it can be applied, saying why at the card's foot, such as a range whose first day comes after the last; what was applied before stays meanwhile. In the dialog, it holds Apply back instead.
- **`filterForm(group)`** is handed the group open, or `null` at the root, so a group of datasheets can filter by what only they have, or return `null` for none there.
- **They're part of the search, not of its field**: setting them runs the search without opening the field, the chips saying what's set, and closing the field (Escape, ✕ with nothing typed, the search button) clears only what's typed. Clear all, removing their chips, or going to another level or library clears them, as `apiRef.closeSearch()` does, which ends the whole search. A controlled `search` holds them as `{ query, filters }`, the field showing while `query` isn't empty or the user opened it, and `apiRef.search(query, filters)` sets both. `MediaPicker` offers a library's filters too.
- Your `slots.noResults` is handed the applied `filters` beside `query`, to say nothing matched them, or to offer clearing them.

## What an asset shows: properties

An asset opens in the library's place (its tile's Open button, or Alt+Enter), showing it by your previewers and its fields by your definitions. The adapter's `properties` hands over plain values, and you define what's shown, as a data grid's columns read a row:

```ts
import type { PropertyDefinitionGroup } from "filecove";

const imageProperties: PropertyDefinitionGroup[] = [
    {
        id: "description",
        title: "Description",
        properties: [
            { field: "alt", label: "Alt text", type: "string", editable: true, maxLength: 250 },
            { field: "caption", label: "Caption", type: "string", multiline: true, editable: true },
        ],
    },
    {
        id: "details",
        properties: [
            {
                field: "dimensions",
                label: "Dimensions",
                type: "string",
                valueGetter: (_, entry) => entry.media?.width ? `${entry.media.width} × ${entry.media.height}` : undefined,
            },
            { field: "size", label: "Size", type: "number", kind: "size", valueGetter: (_, entry) => entry.size },
            { field: "takenAt", label: "Taken", type: "date" },
            { field: "usage", label: "Usage", type: "string", editable: true,
              options: [{ value: "editorial", label: "Editorial" }, { value: "commercial", label: "Commercial" }] },
            { field: "tags", label: "Tags", type: "string", multiple: true, editable: true },
        ],
    },
];

// On the library: { id: "images", ..., properties: imageProperties }
// Or for every library: <MediaManager properties={(asset, section) => ...} />
```

```ts
// The adapter hands over values by the same keys:
async properties(entry) {
    const asset = await api.asset(entry.id);
    return { values: { alt: asset.alt, caption: asset.caption, takenAt: asset.taken_at, usage: asset.usage, tags: asset.tags } };
}
```

- **Types** are `"string"`, `"number"`, `"boolean"` and `"date"`. **Kinds** refine how one is shown: `url` on a string, `size` and `duration` on a number, `datetime` on a date. `options` makes it a choice, `multiple` a list.
- **`valueGetter(value, entry)`** reads it from the raw value or the entry; **`valueFormatter(value, entry)`** gives its text.
- **`render(params)`** draws it entirely your way (a list of renditions with their progress, say), and **`renderEdit(params)`** its editor. Leave out `type` for a property that's only yours, with `render` required.
- **`editable: true`** saves through the adapter's `updateProperties`, `{ [field]: value }`, and offers it in [Edit fields…](#edit-fields) for several at once, unless it says `editMany: false`.
- **`upload`** lets files be uploaded into the part of the asset it shows, a video's subtitles or audio tracks, through the adapter's `uploadPart` (see [Uploading into an asset's parts](#uploading-into-an-assets-parts)).
- `PropertyDisplay`, exported, draws a value the default way, for a `render` that only adds something beside it.

## Previewers

The asset view shows an asset by the first previewer that takes it: the library's own `previewers`, then the media manager's. They're the same `FilePreviewer` as the file manager's (see [Opening and previewing](previewing.md#previewers-of-your-own)). With none, it shows the thumbnail. The media manager plays nothing itself, so an HLS stream is a previewer of yours handing `meta.hls` to hls.js:

```tsx
const hlsPreviewer: FilePreviewer = {
    id: "hls",
    accepts: (entry) => typeof entry.meta?.hls === "string",
    reads: "none",
    render: ({ entry }) => <HlsPlayer src={entry.meta!.hls as string} poster={entry.meta?.poster as string} />,
};
```

## Forms

What's asked of a pick, of files about to be uploaded, and of an asset to be processed again are forms of yours. Each is a function returning a `MediaForm`, or `null` for nothing to ask:

```ts
interface MediaForm<P> {
    defaults: V;                      // what it holds as it's shown
    render(params: P): ReactNode;     // draws it
    ready?(state): boolean | string;  // whether it can go on, or why not
}
```

| Form | Where | Handed |
|---|---|---|
| `pickForm(asset, section)` | `MediaManager` / `MediaPicker`, or a library's `pickForm(asset)` | what's asked of each pick for this use of it: a caption, a link text |
| `uploadForm(files, replacing?)` | a library | what the backend should make of the files: optimize, convert, stream as HLS; `replacing` is the asset whose file is being replaced, when it is |
| `processForm(asset)` | a library | what to make of an asset again |
| `groupForm({ group, parent })` | a library | a group's own fields |
| `filterForm(group)` | a library | what the search is narrowed by (see [Searching and filtering](#searching-and-filtering)) |

The media manager keeps the values and never reads them, so a form follows itself in plain code: a field turned off while another is, what it held dropped.

```tsx
import { MediaFields } from "filecove";
import type { MediaPickForm, MediaPickFormParams } from "filecove";

interface Caption { caption: string; decorative: boolean }

// A component of its own, defined outside, so its hooks and state persist.
function CaptionFields(form: MediaPickFormParams<Caption>) {
    return (
        <MediaFields
            {...form}
            groups={[
                {
                    id: "caption",
                    properties: [
                        { field: "decorative", label: "Decorative", type: "boolean", editable: true },
                        { field: "caption", label: "Caption", type: "string", editable: true, required: true,
                          disabled: form.values.decorative },
                    ],
                },
            ]}
        />
    );
}

const captionForm: MediaPickForm<Caption> = {
    defaults: { caption: "", decorative: false },
    render: (form) => <CaptionFields {...form} />,
    ready: ({ values }) => values.decorative || values.caption.trim() !== "" || "Write a caption first.",
};

<MediaManager<Caption> pickForm={() => captionForm} /* ... */ />;
```

- **`MediaFields`** draws fields from the same definitions properties use, for all of a form or a part; anything else you like can go around them.
- **Return the same form object** each time, not one made inside the function.
- **`ready`** holds the button back (Choose, Upload, Process) until it's `true`, showing the string beside it.
- **Refusals**: when the adapter's `process`, `createGroup` or `updateGroup`, or an upload form's `validate`, rejects with an `Error` carrying `errors` by your backend's keys (as Laravel's validation answers do), the message shows over the form and each field's under it, found by its definition's `errorKey`.

### The backend's errors for picks

Picks are saved by your app, and your backend answers. Pass its answer as `errors`, by its own keys, and say where each pick's are:

```tsx
<MediaManager
    errors={serverErrors}   // { "media.0.caption": ["The caption is required."], "media.2": ["Still processing."] }
    choiceErrorKey={({ index }) => `media.${index}`}
    /* ... */
/>
```

A field finds its own with ``errorKey: ({ index }) => `media.${index}.caption` ``, and a pick form's `errorKeys` lists them so a pick's row counts what's to fix. Keys go by the order the picks were handed over, so a pick moved since still finds its own.

## Uploading

A library takes uploads while its adapter has `upload` and it isn't `readOnly`: the header's Upload, a drop, or a paste. Each file goes through `upload` with what its `uploadForm` held as `values`. While the app takes a pick, what arrives is selected, as WordPress's and Shopify's pickers do.

### Folders as groups

Where `createGroups` allows a group, a folder dropped, pasted or picked with the header's "Upload a folder" (or `apiRef.uploadFolder()`) becomes a group with its files in it, and the folders inside it groups inside that one, all the way down: a manufacturer's 300 photos sorted into folders by product series land sorted. The upload step shows first, reading the folders and saying how many files and groups each makes, and the library's `uploadForm` is asked once, of every file they hold. Files of types the library doesn't take are left out, and so is a folder left with nothing.

- **The groups are made the way New group makes them.** Without a `groupForm`, through the adapter's `createFolder`, named as the folder. With one, a folder brings only its name, so the form says what a group made of it holds, through **`fromFolder`**, which goes to `createGroup`; without `fromFolder`, folders aren't taken there.

  ```tsx
  groupForm: ({ group, parent }) => ({
      // ...the form as New group and Edit show it
      // A folder makes a collection at the root, an album in a collection.
      fromFolder: ({ name }) => ({ name, type: parent ? "Album" : "Collection" }),
  }),
  ```

  The form is asked for the place each group goes, so `parent` is the group it goes in, one just made of the folder around it included. Return `null` to refuse a folder there.
- **`createGroups` is asked at every depth**, with the group each folder would go in, so a library whose albums hold no groups refuses a folder inside an album folder: that folder fails, with what's in it, and the upload panel lists it under the folder's row. The rest go on.
- **A folder whose name a group there already has goes into it**, its files kept beside any of the same name, as uploads always are, so dropping the same folder again with more photos adds them. A folder named as an asset there is made under a free name ("Contactors (2)").
- The group shows as soon as it's made, its tile saying how many of its files are in; the panel's Show goes into it. While the app takes a pick, nothing of a folder is selected, its files being in the group.

### A file the backend already has

A backend that finds uploads by their checksum, and hands back the asset it already has rather than storing a second copy, says so by resolving `upload` with an `UploadResult` in place of the entry:

```ts
upload: async (file, folderId, options) => {
    const body = await send(file, folderId, options); // your own request
    const entry = toEntry(body.asset);

    return body.existing
        ? { entry, existing: true, trail: body.asset.groups.map(toEntry) }
        : entry;
},
```

- **`existing: true`** says the backend had the file already. The media manager says "“front.jpg” is already in the library, in Schneider / Contactors", the upload panel's row says "Already there" with where it is, and a button there opens the asset (in `MediaPicker`, its group, with its tile focused). While the app takes a pick, it's selected, as an upload is.
- **`trail`** is the groups holding it, outermost first, when it isn't in the group the file was uploaded into. Give them from the library's root down, leaving the root out, as a search's trails are, or from higher up, such as the top of your backend: the media manager reads them from below the library's root, wherever that is among them. Give whole entries where a library's `groupHeader` or `groupForm` reads more of a group. Without `trail`, it's taken to be in the group uploaded into.
- A `trail` without `existing` says the backend put a new file in another group than the one it was uploaded into, which the media manager says too ("“front.jpg” was uploaded to Contactors").
- An asset in another library, below another root, can't be shown from this one: store the file again there, or reject with an `Error` saying where it is, which the panel shows.

### Replacing an asset's file

A photo used by twenty products turns out to be the wrong angle: replacing its file once changes it for all twenty, as the asset, its id and its properties stay. Give the adapter `replace`, and the asset view gets a Replace file button:

```ts
replace: async (entry, file, { signal, onProgress, values }) => {
    const body = await send(`/media/${entry.id}/file`, file, { signal, onProgress, values }); // your own request

    return toEntry(body.asset); // as it is now, with `processing` while it's made into what it's delivered as
},
```

- The file picked goes through the library's `acceptUploads`, and its `uploadForm` is asked of it, told which asset it replaces (`uploadForm(files, replacing)`), so it can ask something else of a replacement, or `null` to send it at once. What the form holds goes to `replace` as `values`.
- It runs in the upload panel as an upload does, named by the asset, with its progress, cancel and Try again; the asset's tile and view say "Replacing the file" with a bar meanwhile, and it stays as it was until the new file is in. Picking another file for the same asset while one is still going cancels the first.
- Once it's in, the library is listed again, so list the asset with `processing` while what's made of the new file is made, and it's followed as an upload is. Its picture, its view and the picks of it follow the new file.
- Keep the asset's id, or what's kept of it by id (the picks, the view) is lost. Whether it keeps its name or takes the new file's is your backend's call. Reject with an `Error`, such as "This photo is used in an order and can't be changed", to show the message in the panel's row.
- `MediaPicker` has no asset view, so it doesn't offer it.

### Uploading into an asset's parts

A video gets a French subtitle file, or an audio track in German, or a poster of its own: files that become part of the asset rather than assets of their own. What the parts are is your backend's; the media manager only carries the file there. A part is a property you already show (see [What an asset shows](#what-an-asset-shows-properties)), so it's declared on that property, with `upload`, and given to the adapter's `uploadPart`:

```tsx
const subtitles: PropertyDefinition = {
    field: "subtitles",
    label: "Subtitles",
    render: (params) => <TrackList {...params} />, // your own drawing of the subtitles it has
    upload: {
        part: "subtitles", // what your backend calls it; the `field` when left out
        label: "Add subtitles", // the button's name; "Upload to Subtitles" when left out
        accept: ".vtt,.srt,text/vtt",
        form: (files) => ({
            defaults: { language: guessLanguage(files[0].name), forced: false },
            render: (form) => <SubtitleFields {...form} />, // a component of your own, outside this function
            ready: ({ values }) => !!values.language || "Choose the language it's in.",
        }),
    },
};

// The adapter
uploadPart: async (entry, part, file, { signal, onProgress, values }) => {
    const body = await send(`/media/${entry.id}/${part}`, file, { signal, onProgress, values }); // your own request

    return toEntry(body.asset); // as it is now, with `processing` while the part is being made into what's delivered
},
```

- **The button**: in the asset view, an Upload button after the property's value, shown even while it has none, opens the browser's file picker with the types `accept` takes (one file, or several with `multiple`). A file of another type is left out, saying so.
- **The form** is asked of the files before they're sent, over the asset's view, as a library's `uploadForm` is: a subtitle's language and whether it's forced, an audio track's language and whether it's the default. Its params have `partOf` (the asset) and `part`. Return `null`, or leave `form` out, and the files are sent at once, as a poster would be. What it holds goes to `uploadPart` as `values`, the same for every file sent together.
- **While it's sent**, the files are listed under the property, each with its progress and a way to cancel it, or why it failed and Try again, and the upload panel has them too, with a button opening the asset. The asset's tile and view say "Uploading to Subtitles" with a bar.
- **Once it's in**, the asset's `properties` are asked for again, so your property shows the new part, and the library is listed again: list the asset with `processing` while your backend makes something of the part (an audio track mixed into its stream, say), with `usable: true` while it still plays, and it's followed as an upload is.
- **Refusing** it: reject with an `Error`, such as "intro.webm has French subtitles already", and the message shows under the property and in the panel's row. Checks that only need the form's values belong in its `ready`.
- It's offered for an asset, not a group, where the adapter has `uploadPart`, the library takes files and can be changed, and the asset allows `write`. `MediaPicker` has no asset view, so it doesn't offer it. Linking an asset of another library, such as a group's cover, is a property whose `renderEdit` opens a `MediaPicker` (see [`MediaPicker`](#mediapicker)), not a part.

## Processing

What an asset is made into after its upload (renditions, sizes, formats) is your backend's. The listing says when it's working on one:

```ts
// FileEntry.processing
{ status: "processing", progress: 0.4, label: "Making the 720p rendition" }
{ status: "failed", message: "The file is corrupt." }
{ status: "processing", usable: true } // still usable meanwhile, e.g. a video being re-encoded
```

An asset being processed shows a bar and can't be chosen until it's done, unless `usable`. To follow it, give the adapter one of:

- **`processing(entries, { signal })`**: polled, every 2 s and less often while nothing changes, resolving `{ [id]: state }`, `{ status: "ready", entry? }` when done.
- **`watchProcessing(entries, onChange)`**: pushed, through your own WebSocket or server-sent events; return the function that stops it.

**`process(entry, values, { signal })`**, with a library's `processForm`, gives the asset view a Process button, to ask for more or again: "Transcribe", "Make the responsive sizes". Resolve once the backend takes the work on, then list the asset with `processing`.

## Drawing assets

Three steps, most apps stopping at the second:

```tsx
import { MediaRow, MediaTile } from "filecove";

// 1. A class over the default tile.
renderAsset: (params) => <MediaTile {...params} className="my-tile" />

// 2. A little changed: title, detail, badge, picture.
renderAsset: (params) => <MediaRow {...params} title={params.asset.meta?.title as string} detail="Episode 3" />

// 3. Entirely your own.
renderAsset: ({ asset, thumbnail }) => <img src={thumbnail ?? ""} alt="" />
```

- `renderAsset` goes on a library, or on `MediaManager` for all of them; `renderGroup` the same for groups.
- What makes an asset selectable (its role, keys, focus) stays the component's, around whatever you draw, so it can't be broken. Draw for showing, not acting: buttons belong in the asset view.
- **Every asset in a library must be drawn the same height**, as only those in view are rendered.
- Keep the function outside your component: a new one each render redraws every asset.

## The header's actions

`actions` (`MediaActionGroup[]`) puts your own buttons in `MediaManager`'s header, for what the component leaves to you, such as reordering a group or sharing what's selected. Each gets a `MediaActionContext`: the `section`, its `adapter`, the open `group` and `trail`, what's `viewed`, the `choices`, `readOnly`, and `refresh()`.

## State and the API

As the file manager's, each can be controlled:

| State | Props |
|---|---|
| The library and group open | `location`, `defaultLocation`, `onLocationChange` |
| What's shown in the library's place | `viewed`, `defaultViewed`, `onViewedChange` |
| The search and its filters | `search`, `defaultSearch`, `onSearchChange` (`{ query, filters }`, or `null` while closed) |
| Each library's layout | `layout`, `defaultLayout`, `onLayoutChange` |
| What's selected | `value`, `defaultValue`, `onChange` |

`apiRef` takes a `MediaManagerApi`: `navigate`, `view`, `closeView`, `search`, `closeSearch`, `select`, `choose`, `upload`, `uploadFolder`, `refresh`, `focus`. `relistAfter` and `limits` work as the file manager's do.

## `MediaPicker`

One library to find an asset in and choose it, for a field pointing at an asset of another library, such as a series' poster or a product's manual. It has no list of libraries and no asset view, and of managing a library only uploading and making groups, where you allow them; place it in a dialog of your own:

```tsx
import { MediaPicker } from "filecove";

<Dialog open={open} onClose={close}>
    <MediaPicker
        adapter={adapter}
        section={images}
        allowUpload
        allowCreateGroups
        onChoose={([choice]) => {
            setPoster({ library: choice.section.id, id: choice.asset.id });
            close();
        }}
        onCancel={close}
    />
</Dialog>;
```

It takes `multiple`, `maxChoices`, `canSelect`, `selectGroups`, `filtersVariant`, `pickForm` (which adds the selected column), `value`, `defaultValue` (as `{ asset, values? }`), `onChange`, `slots`, `slotProps`, `relistAfter`, `limits`, `localeText` and `locale`. `allowUpload` lets the user upload into it; uploads still running are cancelled when it closes. `allowCreateGroups` adds New group, for uploads that want a group of their own: it's offered where the library's `createGroups` allows one, asks the library's `groupForm` (or only a name, through `createFolder`), and goes into the group once it's made, so the next upload lands there. There's no Move in the picker, so make the group first, then upload into it. With both, folders uploaded are made groups too, as in the media manager.

### `MediaPicture`

Draws an entry's thumbnail, or its type icon, in a box you size, for the field showing what was picked:

```tsx
import { MediaPicture } from "filecove";

<MediaPicture entry={poster.asset} adapter={adapter} style={{ width: 96, aspectRatio: "16 / 9" }} />
```
