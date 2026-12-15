import type { LocaleText, UndoChange } from "../types";

// A change undone or redone, as the menu's items name it: "Undo rename".
const CHANGES: Record<UndoChange, string> = {
    rename: "rename",
    newFolder: "new folder",
    copy: "copy",
    move: "move",
    trash: "move to trash",
    restore: "restore",
};

const UNDONE: Record<UndoChange, string> = {
    rename: "Rename undone",
    newFolder: "New folder undone",
    copy: "Copy undone",
    move: "Move undone",
    trash: "Move to trash undone",
    restore: "Restore undone",
};

const itOrThem = (count: number) => (count === 1 ? "it" : "them");

// An entry by name, or several by count.
const entries = (count: number, name: string) => (count === 1 ? `“${name}”` : `${count} items`);

const files = (count: number) => (count === 1 ? "1 file" : `${count} files`);

const items = (count: number) => (count === 1 ? "1 item" : `${count} items`);

const downloads = (count: number) => (count === 1 ? "a download" : `${count} downloads`);

const folders = (count: number) => (count === 1 ? "1 folder" : `${count} folders`);

// Files and folders together, leaving out a count of none unless both are.
const filesAndFolders = (fileCount: number, folderCount: number) => {
    if (fileCount > 0 && folderCount > 0) {
        return `${files(fileCount)} and ${folders(folderCount)}`;
    }

    return folderCount > 0 ? folders(folderCount) : files(fileCount);
};

/**
 * The components' own text in US English, the file manager's and the media manager's, which every
 * key left out of `localeText` falls back to. It has every key, so it's the place to start a
 * translation from.
 */
export const enUS: LocaleText = {
    loading: "Loading",
    cancel: "Cancel",
    close: "Close",
    back: "Back",
    tryAgain: "Try again",

    itemCount: (count) => (count === 1 ? "1 item" : `${count} items`),
    typeFolder: "Folder",
    typeFile: "File",
    typeImage: "Image",
    typeVideo: "Video",
    typeAudio: "Audio",
    typeText: "Text",
    typeArchive: "Archive",

    sortBy: "Sort by",
    sortName: "Name",
    sortSize: "Size",
    sortType: "Type",
    sortModified: "Modified",
    sortRelevance: "Relevance",
    sortAToZ: "A to Z",
    sortZToA: "Z to A",
    sortSmallestFirst: "Smallest first",
    sortLargestFirst: "Largest first",
    sortOldestFirst: "Oldest first",
    sortNewestFirst: "Newest first",
    sortTrashed: "Trashed",
    sortedColumn: (order) => `, sorted ${order}`,

    showSidebar: "Show sidebar",
    forward: "Forward",
    select: "Select",
    doneSelecting: "Done selecting",
    search: "Search",
    searchFolder: "Search in folder",
    searchEverywhere: "Search everywhere",
    searchIn: (folder) => `Search in ${folder}`,
    searchInSections: (count) => (count === 1 ? "Search in 1 section" : `Search in ${count} sections`),
    searchSections: "Sections to search",
    allSections: "All sections",
    sectionCount: (count) => (count === 1 ? "1 section" : `${count} sections`),
    clearSearch: "Clear search",
    closeSearch: "Close search",
    gridView: "Grid view",
    listView: "List view",
    viewOptions: "View options",
    showHiddenFiles: "Show hidden files",
    showHiddenFilesShortcut: "Ctrl+H",
    zoom: "Zoom",
    zoomReset: "Reset zoom",
    zoomResetFrom: (percent) => `${percent}, reset zoom`,
    zoomChanged: (percent) => `Zoom ${percent}`,
    path: "Path",
    folderMenu: "Folder menu",
    editPath: "Go to path",
    pathPlaceholder: "Type a path and press Enter",
    pathNoSection: (name) => `There is no section called “${name}”.`,
    pathNotFound: (name, folder) => `“${name}” isn't in “${folder}”.`,
    pathNotFolder: (name) => `“${name}” isn't a folder.`,
    pathListFailed: (folder, reason) => `Couldn't open “${folder}”${reason ? `: ${reason}` : "."}`,

    sidebarTitle: "Files",
    mainMenu: "Main menu",
    sidebar: "Sidebar",
    sections: "Sections",
    noFolders: "No folders",
    folderLoadFailed: "Couldn't load",
    retry: "Retry",

    noSections: "No sections to show",
    folderEmpty: "Folder is empty",
    folderOpenFailed: "Couldn't open this folder",
    searchNoResults: "No results found",
    searchNoResultsHint: "Try a different search",
    searchResultCount: (count) => (count === 0 ? "No results" : count === 1 ? "1 result" : `${count} results`),
    searchResults: "Search results",
    searchAll: "All",
    searchTabs: "Results by section",
    searchLocation: "Location",
    searchFailed: (section) => `Couldn't search ${section}`,
    searchSomeFailed: "Some sections couldn't be searched",
    selectedCount: (count) => (count === 1 ? "1 item selected" : `${count} items selected`),
    selectItems: "Select items",
    selectionCount: (count) => `${count} selected`,
    selectAll: "Select all",
    selectNone: "Select none",
    selectionActions: "Actions for the selection",

    newFolder: "New folder",
    untitledFolder: (number) => (number === 1 ? "New folder" : `New folder (${number})`),
    renameTitle: (kind) => `Rename ${kind}`,
    nameLabel: (kind) => (kind === "folder" ? "Folder name" : "File name"),
    create: "Create",
    rename: "Rename",
    nameReserved: (name, kind) => `A ${kind} can't be called "${name}".`,
    nameHasSlash: (kind) => `${kind === "folder" ? "Folder" : "File"} names can't contain "/".`,
    nameTaken: (kind) => `A ${kind} with that name already exists.`,
    createFailed: "Couldn't create the folder.",
    renameFailed: (kind) => `Couldn't rename the ${kind}.`,
    createDone: (name) => `Created folder “${name}”`,
    renameDone: (name, newName) => `Renamed “${name}” to “${newName}”`,

    delete: "Delete",
    deleteTitle: (count, name) => `Delete ${entries(count, name)}?`,
    deleteWarning: (count, hasFolders) => {
        if (!hasFolders) {
            return "This can't be undone.";
        }

        return count === 1
            ? "Everything in it is deleted too. This can't be undone."
            : "Folders are deleted with everything in them. This can't be undone.";
    },
    deleteFailed: (count) => `Couldn't delete ${itOrThem(count)}.`,
    deleteDone: (count, name) => `Deleted ${entries(count, name)}`,

    trashEmpty: "Trash is empty",
    trashLocation: "Original location",
    trashHint: "Items in the trash can be restored to where they were, or deleted for good.",
    trashEmptyButton: "Empty trash…",
    emptyTrashTitle: "Empty the trash?",
    emptyTrashWarning: "Everything in the trash is deleted for good. This can't be undone.",
    emptyTrash: "Empty trash",
    emptyTrashFailed: "Couldn't empty the trash.",
    emptyTrashDone: "Emptied the trash",
    trashDone: (count, name) => `Moved ${entries(count, name)} to the trash`,
    trashFailed: (count, name) => `Couldn't move ${entries(count, name)} to the trash`,
    restoreDone: (count, name) => `Restored ${entries(count, name)}`,
    showRestored: "Show",
    restoreFailed: (count, name) => `Couldn't restore ${entries(count, name)}`,
    restoreTitle: (count, name) => `Restore ${entries(count, name)}`,
    restoreConflictMessage: (count, name) =>
        count === 1
            ? `“${name}” already exists in the folder it goes back to.`
            : `${count} items already exist in the folders they go back to.`,
    restoreSharedMessage: (count, name) =>
        count === 1
            ? `Another item going back to the same folder is also named “${name}”.`
            : `${count} items going back to the same folders have the same names as others going there.`,

    copyToTitle: (count, name) => `Copy ${entries(count, name)} to…`,
    moveToTitle: (count, name) => `Move ${entries(count, name)} to…`,
    copyHere: "Copy here",
    moveHere: "Move here",
    pickerLocations: "Locations",
    pickerFolders: (folderName) => `Folders in ${folderName}`,
    pickerReadOnly: "This folder is read-only",
    pickerMoving: "This folder is being moved",
    pickerTrashing: "This folder is being moved to the trash",
    pickerRestoring: "This folder is being restored",
    folderLocked: "Read-only",
    entryMoving: "Being moved",
    entryTrashing: "Being moved to the trash",
    entryRestoring: "Being restored",
    copyTitle: (count, name) => `Copy ${entries(count, name)}`,
    moveTitle: (count, name) => `Move ${entries(count, name)}`,
    copyFailedNotice: (count, name, folderName) => `Couldn't copy ${entries(count, name)} to “${folderName}”`,
    moveFailedNotice: (count, name, folderName) => `Couldn't move ${entries(count, name)} to “${folderName}”`,
    copyDone: (count, name, folderName) => `Copied ${entries(count, name)} to “${folderName}”`,
    moveDone: (count, name, folderName) => `Moved ${entries(count, name)} to “${folderName}”`,
    copyPartlyDone: (done, count, folderName) => `Copied ${done} of ${items(count)} to “${folderName}”`,
    movePartlyDone: (done, count, folderName) => `Moved ${done} of ${items(count)} to “${folderName}”`,
    clipboardCut: (count, name) => `Cut ${entries(count, name)}, ready to paste`,
    clipboardCopied: (count, name) => `Copied ${entries(count, name)}, ready to paste`,

    undo: "Undo",
    redo: "Redo",
    undoChange: (change) => `Undo ${CHANGES[change]}`,
    redoChange: (change) => `Redo ${CHANGES[change]}`,
    undone: (change) => UNDONE[change],
    undoFailed: (change) => `Couldn't undo the ${CHANGES[change]}`,
    redoFailed: (change) => `Couldn't redo the ${CHANGES[change]}`,
    undoChanged: (count, name) =>
        count === 1
            ? `“${name}” has changed since, so nothing was done.`
            : `${count} items have changed since, so nothing was done.`,
    undoNotEmpty: (name) => `“${name}” isn't empty any more, so it's kept.`,
    undoCopyTitle: (count, name) => `Undo copying ${entries(count, name)}?`,
    undoCopyWarning: (count, folderName) =>
        count === 1
            ? `The copy in “${folderName}” is deleted for good.`
            : `The ${count} copies in “${folderName}” are deleted for good.`,

    conflictMessage: (count, name, folderName) =>
        count === 1
            ? `“${name}” already exists in “${folderName}”.`
            : `${count} items already exist in “${folderName}”.`,
    conflictSharedMessage: (count, name, folderName) =>
        count === 1
            ? `Another item going into “${folderName}” is also named “${name}”.`
            : `${count} items going into “${folderName}” have the same names as others going there.`,
    conflictSharedToo: (count, name) =>
        count === 1
            ? `“${name}” is also the name of another item going there.`
            : `${count} more have the same names as other items going there.`,
    conflictHint: (count) => `Replace what is there, keep both with new names, or skip ${itOrThem(count)}.`,
    conflictMergeHint: (count) =>
        count === 1
            ? "Merge what's in it into the folder already there, replacing files with the same names, keep both " +
              "with a new name, or skip it."
            : "Merge the folders into the ones already there, replacing files with the same names, keep both " +
              "with new names, or skip them.",
    conflictKindHint: (count, kind) =>
        count === 1
            ? `A ${kind === "folder" ? "file can't replace a folder" : "folder can't replace a file"}. Keep both ` +
              "with a new name, or skip it."
            : "A file and a folder can't replace each other. Keep both with new names, or skip them.",
    conflictLockedHint: (count, kind) =>
        count === 1
            ? `The ${kind} there is read-only, so it can't be ${kind === "folder" ? "merged into" : "replaced"}. ` +
              "Keep both with a new name, or skip it."
            : "The items there are read-only, so they can't be replaced. Keep both with new names, or skip them.",
    conflictNothingReplacedHint:
        "Nothing there can be replaced: some of it is read-only, and a file and a folder can't replace each " +
        "other. Keep both with new names, or skip them.",
    conflictReplaceMerges: (count) =>
        count === 1
            ? "Replacing a folder merges what's in it into the one already there."
            : "Replacing folders merges what's in them into the ones already there.",
    conflictKindKept: (count, name) =>
        `A file and a folder can't replace each other, so ${
            count === 1 ? `“${name}” would get a new name` : `${count} items would get new names`
        }.`,
    conflictLockedKept: (count, name) =>
        count === 1
            ? `“${name}” is read-only there, so the one coming in would get a new name.`
            : `${count} items are read-only there, so the ones coming in would get new names.`,
    skip: "Skip",
    keepBoth: "Keep both",
    replace: "Replace",
    merge: "Merge",

    upload: "Upload",
    uploadTitle: (count, name, folderName) => `Upload ${entries(count, name)} to “${folderName}”`,
    uploadFoldersFailedTitle: (count, name) => `Couldn't upload ${count === 1 ? `“${name}”` : `${count} folders`}`,
    uploadFoldersOnly: "Folders can't be uploaded here, only files.",
    uploadFoldersLeftOut: (count, name) =>
        `Folders can't be uploaded here, so ${count === 1 ? `“${name}” is` : `${count} folders are`} left out.`,
    uploadFailedTitle: (count, name) => `Couldn't upload ${count === 1 ? `“${name}”` : `${count} items`}`,
    uploadTypesOnly: (sectionName, types) => `“${sectionName}” only takes these types of files: ${types}.`,
    uploadTypesLeftOut: (count, name, sectionName, types) =>
        `${count === 1 ? `“${name}” is` : `${count} files are`} left out, since “${sectionName}” only takes ` +
        `these types of files: ${types}.`,
    uploadNamesRefused: (count, name, reason) =>
        count === 1
            ? `“${name}” can't be uploaded here: ${reason}`
            : `${count} items can't be uploaded here, as their names aren't allowed, such as “${name}”: ${reason}`,
    uploadShown: (name, folderName) => `Showing “${name}” in “${folderName}”`,

    download: "Download",

    showProperties: "Show properties",
    propertiesShown: "Properties shown",
    propertiesHidden: "Properties hidden",
    resizeProperties: "Resize properties",
    resizeSidebar: "Resize sidebar",

    previous: "Previous",
    next: "Next",
    previewPosition: (name, position, count) => `${name}, ${position} of ${count}`,
    previewUnavailable: "No preview available",
    modifiedOn: (date) => `Modified ${date}`,
    previewFailed: "Couldn't preview this file",
    fileEmpty: "File is empty",
    previewTruncated: (size) => `Showing the first ${size}`,
    previewMediaFailed: "The browser couldn't load it, or can't show this kind of file.",
    previewLoadFailed: "Couldn't get the file.",
    serverError: (status, statusText) => `The server answered ${status}${statusText && ` ${statusText}`}.`,
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    zoomFit: "Best fit",
    rotateClockwise: "Rotate clockwise",
    rotateCounterclockwise: "Rotate counterclockwise",
    fullScreen: "Full screen",
    exitFullScreen: "Exit full screen",
    moreActions: "More actions",
    previewShowMore: "Show more",
    previewPdfUnavailable: "This browser can't show PDF files here.",
    previewOpenInTab: "Open in a new tab",
    previewFontCharacters: "ABCDEFGHIJKLMNOPQRSTUVWXYZ\nabcdefghijklmnopqrstuvwxyz\n0123456789 .,:;!?&@#%*()[]{}",
    previewFontSample: "The quick brown fox jumps over the lazy dog.",
    previewFontSize: (size) => `${size} px`,

    keyboardShortcuts: "Keyboard shortcuts",
    shortcutsGeneral: "General",
    shortcutsNavigation: "Navigation",
    shortcutsSelection: "Selection",
    shortcutsSearch: "Search",
    shortcutsSidebar: "Sidebar",
    shortcutsPreview: "Preview",
    shortcutsActions: "Actions",
    shortcutContextMenu: "Open the context menu",
    shortcutToggleHidden: "Show or hide hidden files",
    shortcutPasteFiles: "Upload files from the clipboard",
    shortcutToggleSidebar: "Show or hide the sidebar",
    shortcutToggleProperties: "Show or hide the properties",
    shortcutResizePanes: "Resize the sidebar or the properties, on their edge",
    shortcutSaveProperty: "Save a property being edited, Ctrl+Enter over several lines",
    shortcutSwitchPane: "Switch between the sidebar, the content and the properties",
    shortcutExpand: "Expand a folder",
    shortcutCollapse: "Collapse a folder",
    shortcutOpen: "Open the focused item",
    shortcutGoUp: "Go to the folder above",
    shortcutMove: "Move between items",
    shortcutFirstLast: "Go to the first or last item",
    shortcutPage: "Move a page up or down",
    shortcutTypeAhead: "Go to an item by its name",
    shortcutTypeAheadKeys: "Type its first letters",
    shortcutToggleSelected: "Select or deselect the focused item",
    shortcutExtend: "Extend the selection",
    shortcutSelectRange: "Select up to the focused item",
    shortcutMoveOnly: "Move without selecting",
    shortcutSearchResults: "Go from the search field to the results",
    shortcutPreviewStep: "Previous or next file",
    shortcutFirstLastFile: "First or last file",
    shortcutZoomOriginal: "Original size",
    shortcutPan: "Move around a zoomed-in image",

    keyCtrl: "Ctrl",
    keyShift: "Shift",
    keyAlt: "Alt",
    keyEnter: "Enter",
    keyEscape: "Esc",
    keySpace: "Space",
    keyBackspace: "Backspace",
    keyDelete: "Delete",
    keyInsert: "Insert",
    keyTab: "Tab",
    keyHome: "Home",
    keyEnd: "End",
    keyPageUp: "Page Up",
    keyPageDown: "Page Down",
    keyMenu: "Menu",
    keyArrows: "Arrow keys",

    uploads: "Uploads",
    uploadsActive: (count) => `Uploading ${files(count)}`,
    uploadsFailed: (count) => `Couldn't upload ${files(count)}`,
    uploadsDone: (count) => `Uploaded ${files(count)}`,
    uploadsCancelled: "Uploads cancelled",
    uploadsPreparing: "Preparing to upload",
    uploadsDoneCount: (count) => `${count} uploaded`,
    uploadsCancelledCount: (count) => `${count} cancelled`,
    uploadProgress: (sent, total) => `${sent} of ${total}`,
    uploadsHide: "Hide the uploads",
    uploadsShow: "Show the uploads",
    uploadsCancelAll: "Cancel every upload",
    uploadsClose: "Close",
    uploadQueued: "Waiting",
    uploadUploading: "Uploading",
    uploadCancelled: "Cancelled",
    uploadFailed: "Couldn't upload it.",
    uploadDone: "Uploaded",
    uploadAlreadyThere: "Already there",
    uploadCancel: (fileName) => `Cancel uploading ${fileName}`,
    uploadRetry: (fileName) => `Upload ${fileName} again`,
    uploadShow: (fileName) => `Show ${fileName} in its folder`,
    uploadReplacingWith: (fileName) => `Replacing with “${fileName}”`,
    uploadReplacedWith: (fileName) => `Replaced with “${fileName}”`,
    uploadPartOf: (part, name) => `${part} of “${name}”`,
    uploadPreparing: "Preparing",
    uploadFolderProgress: (done, total) => `${done} of ${files(total)}`,
    uploadFolderDone: (count) => files(count),
    uploadFolderFailed: (count, total) => `Couldn't upload ${count} of ${files(total)}`,
    uploadFolderSkipped: (count) => `${files(count)} of other types left out`,
    uploadFailuresShow: (name) => `Show what failed in ${name}`,
    uploadFailuresHide: (name) => `Hide what failed in ${name}`,
    uploadFailures: (name) => `What failed in ${name}`,
    uploadFailedFolder: (count) =>
        count === 0 ? "Couldn't upload this folder" : `Couldn't upload this folder or the ${files(count)} in it`,
    uploadFailuresMore: (count) => `And ${count} more`,
    keptBothName: (name, number) => `${name} (${number})`,

    downloads: "Downloads",
    downloadsPreparing: (count) => `Preparing ${downloads(count)}`,
    downloadsReady: (count) => (count === 1 ? "A download is ready" : `${count} downloads are ready`),
    downloadsFailed: (count) => (count === 1 ? "A download failed" : `${count} downloads failed`),
    downloadsReadyCount: (count) => `${count} ready`,
    downloadsFailedCount: (count) => `${count} failed`,
    downloadsHide: "Hide the downloads",
    downloadsShow: "Show the downloads",
    downloadsCancelAll: "Cancel every download",
    downloadsClose: "Close",
    downloadItems: (count) => `${count} items`,
    downloadQueued: "Waiting",
    downloadPreparing: "Preparing…",
    downloadProgress: (loaded, total) => `${loaded} of ${total}`,
    downloadReady: "Ready to download",
    downloadFailed: (count) => `Couldn't download ${itOrThem(count)}.`,
    downloadCancel: (count, name) => `Cancel downloading ${entries(count, name)}`,
    downloadRetry: (count, name) => `Download ${entries(count, name)} again`,
    downloadSave: (count, name) => `Download ${entries(count, name)}`,

    transfers: "Copying and moving",
    transfersActive: (copying, moving) => {
        if (copying > 0 && moving > 0) {
            return `Copying ${items(copying)} and moving ${items(moving)}`;
        }

        return copying > 0 ? `Copying ${items(copying)}` : `Moving ${items(moving)}`;
    },
    transfersFailed: (copying, moving) => {
        if (copying > 0 && moving > 0) {
            return `Couldn't copy ${items(copying)} or move ${items(moving)}`;
        }

        return copying > 0 ? `Couldn't copy ${items(copying)}` : `Couldn't move ${items(moving)}`;
    },
    transfersFailedCount: (count) => `${count} failed`,
    transferProgress: (done, total) => `${done} of ${total}`,
    transfersHide: "Hide the copies and moves",
    transfersShow: "Show the copies and moves",
    transfersCancelAll: "Cancel every copy and move",
    transfersClose: "Close",
    transferItems: (count) => `${count} items`,
    transferCopyQueued: (folderName) => `Waiting to copy to “${folderName}”`,
    transferMoveQueued: (folderName) => `Waiting to move to “${folderName}”`,
    transferCopying: (folderName) => `Copying to “${folderName}”`,
    transferMoving: (folderName) => `Moving to “${folderName}”`,
    transferItemsDone: (done, count) => `${done} of ${items(count)}`,
    transferCopiedSome: (done, count) => `${done} of ${items(count)} copied`,
    transferMovedSome: (done, count) => `${done} of ${items(count)} moved`,
    transferCopyFailed: (count) => `Couldn't copy ${itOrThem(count)}.`,
    transferMoveFailed: (count) => `Couldn't move ${itOrThem(count)}.`,
    transferCopyCancel: (count, name) => `Cancel copying ${entries(count, name)}`,
    transferMoveCancel: (count, name) => `Cancel moving ${entries(count, name)}`,
    transferCopyRetry: (count, name) => `Copy ${entries(count, name)} again`,
    transferMoveRetry: (count, name) => `Move ${entries(count, name)} again`,

    properties: "Properties",
    propertiesClose: "Close the properties",
    propertiesMoreActions: "More actions",
    propertiesNothingSelected: "Select an item to see its properties",
    propertiesItems: (count) => (count === 1 ? "1 item" : `${count} items`),
    propertiesType: "Type",
    propertiesTypeWithMime: (type, mimeType) => `${type} (${mimeType})`,
    propertiesSize: "Size",
    propertiesSizeExact: (size, bytes) => `${size} (${bytes})`,
    propertiesContents: "Contents",
    propertiesTotals: (fileCount, folderCount, size) =>
        fileCount === 0 && folderCount === 0
            ? "Empty"
            : `${filesAndFolders(fileCount, folderCount)}, totalling ${size}`,
    propertiesKinds: (fileCount, folderCount) => filesAndFolders(fileCount, folderCount),
    propertiesCounting: "Counting",
    propertiesLocation: "Location",
    propertiesOriginalLocation: "Original location",
    propertiesSeveralFolders: "Several folders",
    propertiesOpenLocation: "Open item location",
    propertiesOpenOriginalLocation: "Open original location",
    propertiesTrashed: "Trashed",
    propertiesModified: "Modified",
    propertiesCreated: "Created",
    propertiesDimensions: "Dimensions",
    propertiesDuration: "Duration",
    propertiesRename: "Rename…",
    propertiesLoading: "Loading",
    propertiesFailed: "Couldn't get the rest of the properties.",
    propertiesCountFailed: (count) => `Couldn't count what's in ${itOrThem(count)}.`,
    propertiesTryAgain: "Try again",
    propertiesCopy: (label) => `Copy ${label}`,
    propertiesCopied: (label) => `${label} copied`,
    propertiesEdit: (label) => `Edit ${label}`,
    propertiesUploadTo: (label) => `Upload to ${label}`,
    propertiesPartUploads: (label) => `Uploading to ${label}`,
    propertiesNotSet: "Not set",
    propertiesSave: "Save",
    propertiesCancel: "Cancel",
    propertiesSaved: (label) => `${label} saved`,
    propertiesSaveFailed: (label) => `Couldn't save ${label}.`,
    propertiesAddTag: "Add a tag",
    propertiesRemoveTag: (tag) => `Remove “${tag}”`,
    propertiesNone: "None",
    propertiesAddOption: "Add…",
    propertiesYes: "Yes",
    propertiesNo: "No",

    mediaLibraries: "Libraries",
    mediaChooseLibrary: "Show libraries",
    mediaCloseLibraries: "Close",
    mediaNoLibraries: "No libraries to show",
    mediaEmpty: "Nothing here yet",
    mediaNoMatches: "No media matches",
    mediaLoadFailed: "Couldn't load this library.",
    mediaGroupLoadFailed: "Couldn't load this group.",
    mediaGroup: "Group",
    mediaGroupPath: "Path",
    mediaInGroup: (name) => `In ${name}`,
    mediaGroupDetails: (name) => `Details of ${name}`,
    mediaMoreActions: "More actions",
    mediaFilters: "Filters",
    mediaFiltersSet: (count) => (count === 1 ? "Filters, 1 set" : `Filters, ${count} set`),
    mediaFiltersApplied: "Filters set",
    mediaRemoveFilter: (label) => `Remove filter ${label}`,
    mediaClearFilters: "Clear all",
    mediaFiltersHeld: "These filters are applied once they're complete.",
    mediaApplyFilters: "Apply",
    mediaNewGroup: "New group",
    mediaGroupName: "Group name",
    mediaCreateGroupFailed: "Couldn't create the group.",
    mediaGroupCreated: (name) => `Created ${name}`,
    mediaInNewGroup: (name) => `Created ${name}, now in it`,
    mediaEditGroup: "Edit",
    mediaEditGroupTitle: (name) => `Edit “${name}”`,
    mediaSaveGroup: "Save",
    mediaSaveGroupFailed: "Couldn't save the group.",
    mediaLoadGroupFailed: "Couldn't load what this group holds.",
    mediaGroupSaved: (name) => `Saved ${name}`,
    mediaMove: "Move",
    mediaMoveHere: "Move here",
    mediaMoveNoGroups: "No groups in here",
    mediaMoveChooseLibrary: "Choose a library first.",
    mediaMoveAlreadyHere: "It's here already.",
    mediaMoveAllHere: "They're all here already.",
    mediaShowMoved: "Show",
    mediaDeleteWarning: (count, hasGroups) => {
        if (!hasGroups) {
            return "This can't be undone.";
        }

        return count === 1
            ? "Everything in it is deleted too. This can't be undone."
            : "Groups are deleted with everything in them. This can't be undone.";
    },
    mediaMoveTo: "Move to…",
    mediaNotDeleted: (names, count) => {
        const quoted = names.map((name) => `“${name}”`);
        const listed =
            quoted.length < 2 ? quoted.join("") : `${quoted.slice(0, -1).join(", ")} and ${quoted[quoted.length - 1]}`;

        if (count > names.length) {
            return `${quoted.join(", ")} and ${count - names.length} more weren't deleted.`;
        }

        return `${listed} ${count === 1 ? "wasn't" : "weren't"} deleted.`;
    },
    mediaEditFields: "Edit fields…",
    mediaEditFieldsTitle: (count, name) => (count === 1 ? `Edit fields of “${name}”` : `Edit fields of ${count} items`),
    mediaEditFieldsHint: "Tick the fields to change. Each is set the same for all of them, and the rest stay as they are.",
    mediaChangeField: (label) => `Change ${label}`,
    mediaFieldMixed: "Mixed",
    mediaListChange: (label) => `How to change ${label}`,
    mediaListAdd: "Add",
    mediaListRemove: "Remove",
    mediaListReplace: "Replace all",
    mediaEditFieldsNone: "Tick a field to change.",
    mediaEditFieldsRequired: (label) => `${label} can't be left empty.`,
    mediaFieldsSaved: (count, name) => (count === 1 ? `Saved the fields of “${name}”` : `Saved the fields of ${count} items`),
    mediaSaveFieldsFailed: (count) =>
        count === 1 ? "Couldn't save the fields." : `Couldn't save the fields of ${count} items.`,
    mediaNotSaved: (names, count) => {
        const quoted = names.map((name) => `“${name}”`);
        const listed =
            quoted.length < 2 ? quoted.join("") : `${quoted.slice(0, -1).join(", ")} and ${quoted[quoted.length - 1]}`;

        if (count > names.length) {
            return `${quoted.join(", ")} and ${count - names.length} more weren't saved.`;
        }

        return `${listed} ${count === 1 ? "wasn't" : "weren't"} saved.`;
    },
    mediaMoveNoGroupsHere: "A group can't go here.",
    mediaMoveRefusedHere: "Nothing can be moved here.",
    mediaSelected: (count) => (count === 1 ? "1 selected" : `${count} selected`),
    mediaChosen: "Selected",
    mediaNothingChosen: "Nothing selected yet. What you select shows here.",
    mediaCloseChosen: "Close",
    mediaRemoveChoice: (name) => `Remove ${name}`,
    mediaChoiceItem: (name, position, count) => `${name}, ${position} of ${count}`,
    mediaChoicesHint: "Press Space to pick it up, the arrow keys to move it, and Space again to put it down. Delete removes it.",
    mediaChoicesDetailsHint: "Enter opens its details.",
    mediaChoicePickedUp: (name, position, count) => `Picked up ${name}, at ${position} of ${count}.`,
    mediaChoiceMoved: (name, position, count) => `${name} moved to ${position} of ${count}.`,
    mediaChoiceDropped: (name, position, count) => `${name} put down at ${position} of ${count}.`,
    mediaChoiceCancelled: (name, position, count) => `Move cancelled. ${name} is back at ${position} of ${count}.`,
    mediaChoiceDetails: (name) => `Details for ${name}`,
    mediaChoiceProblems: (count) => `${count} to fix`,
    mediaChoicesBack: "Back to selected",
    mediaShowInLibrary: "Show in library",
    mediaClearSelection: "Clear selection",
    mediaChoose: "Choose",
    mediaDuration: (duration) => `Length ${duration}`,
    mediaDimensions: (width, height) => `${width} by ${height} pixels`,
    mediaOpenAsset: (name) => `Open ${name}`,
    mediaBackToLibrary: (library) => `Back to ${library}`,
    mediaPreviousAsset: "Previous",
    mediaNextAsset: "Next",
    mediaSelectAsset: "Select",
    mediaPreviewFailed: "Couldn't show this file.",
    mediaDropToUpload: (library) => `Drop files to upload them to “${library}”`,
    mediaUploadFiles: "Files to upload",
    mediaUploading: "Uploading",
    mediaUploadingFile: (name) => `Uploading “${name}”`,
    mediaUploadExisting: (name, place) => `“${name}” is already in the library, in ${place}`,
    mediaUploadElsewhere: (name, place) => `“${name}” was uploaded to ${place}`,
    mediaUploadFolder: "Upload a folder",
    mediaUploadFolders: "Folders to upload",
    mediaUploadFoldersNote: "Each folder becomes a group here, and the folders in it groups inside that one.",
    mediaUploadFolderHolds: (count, groups) => (groups === 0 ? files(count) : `${files(count)} in ${groups + 1} groups`),
    mediaUploadFolderMerged: "Goes into the group of its name here",
    mediaUploadFolderNothing: "Nothing in it can be uploaded here",
    mediaUploadFolderUnread: "Couldn't be read",
    mediaGroupRefusedIn: (place) => `A group can't be made of it in “${place}”`,
    mediaProcessing: "Processing",
    mediaProcessingFailed: "Processing failed",
    mediaUnavailable: "Can't be chosen",
    mediaProcess: "Process",
    mediaProcessTitle: (name) => `Process “${name}”`,
    mediaBackToAsset: (name) => `Back to “${name}”`,
    mediaProcessFailed: "Couldn't start processing this file.",
    mediaProcessUnavailable: "This can't be processed right now.",
    mediaProcessSent: (name) => `Sent ${name} to be processed`,
    mediaReplaceFile: "Replace file",
    mediaReplaceTitle: (name) => `Replace the file of “${name}”`,
    mediaReplaceRefusedTitle: (name) => `Couldn't replace the file of “${name}”`,
    mediaReplaceNewFile: "New file",
    mediaReplace: "Replace",
    mediaReplacing: "Replacing the file",
    mediaReplaceDone: (name) => `Replaced the file of “${name}”`,
    mediaPartTitle: (count, part, name) =>
        count === 1 ? `Upload a file to ${part} of “${name}”` : `Upload ${count} files to ${part} of “${name}”`,
    mediaPartRefusedTitle: (count, part, name) =>
        count === 1 ? `Couldn't upload a file to ${part} of “${name}”` : `Couldn't upload ${count} files to ${part} of “${name}”`,
    mediaUploadingPart: (part) => `Uploading to ${part}`,
    mediaPartUploaded: (fileName, part, name) => `Uploaded “${fileName}” to ${part} of “${name}”`,
    mediaUploadRefused: "These files can't be uploaded with what's filled in.",
    mediaChoiceUnfilled: "Needs filling in",
    mediaChoicesUnfilled: (count) => (count === 1 ? "Fill in the 1 that needs it" : `Fill in the ${count} that need it`),
    mediaChoicesProcessing: (count) =>
        count === 1 ? "Waiting for 1 to finish processing" : `Waiting for ${count} to finish processing`,
    mediaChoicesUnavailable: (count) =>
        count === 1 ? "Take out the 1 that can't be chosen" : `Take out the ${count} that can't be chosen`,
    mediaSelectedOf: (count, max) => `${count} of ${max} selected`,
    mediaCountOf: (count, max) => `${count} of ${max}`,
    mediaChoicesFull: "Limit reached. Take one out to add another.",
    mediaOverLimit: (max) => `Over the limit of ${max}`,
};
