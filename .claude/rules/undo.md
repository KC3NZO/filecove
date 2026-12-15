---
paths:
  - "src/types/undo.ts"
  - "src/utils/undo.ts"
  - "src/components/file-manager/file-manager.tsx"
  - "src/components/notice/notice-bar.tsx"
  - "src/components/file-manager/sidebar/main-menu.tsx"
  - "src/components/file-manager/dialogs/delete-dialog.tsx"
  - "src/store/transfer-queue.ts"
  - "src/types/adapter.ts"
  - "src/utils/shortcut.ts"
  - "src/utils/trash.ts"
  - "playground/mocks/mock-adapter.ts"
  - "playground/app.tsx"
---

# Undo

Changes made through the file manager can be undone, several steps back, and done again once undone, as in Windows and macOS, where GNOME Files keeps only the last. Ctrl+Z undoes, Shift+Ctrl+Z or Ctrl+Y redoes, the main menu has "Undo rename" and "Redo move" as in GNOME 46, and each change shows a notice over the content with Undo, as Drive and Dropbox do. The user chose the notice and the several steps on 2026-10-25.

## What can be undone

| Change | Undone | Redone |
|---|---|---|
| Rename (`rename`) | renamed back | renamed again |
| New folder, from the menu or the picker (`newFolder`) | deleted, only while it's still empty | made again, by its name |
| Copy, by the picker, a paste or a drop (`copy`) | the copies deleted, through the adapter they went into, once the delete dialog confirms | copied again, keeping both |
| Move, by the picker, a paste or a drop (`move`) | moved back, each to the folder it came from, across to its own adapter when it went into another's, taking back its own name when it was kept both on the way in under another and the name is free | moved again, keeping both |
| Move to the trash, by `ActionContext.trash` or a drop on the trash (`trash`) | restored, each to the folder it came from, keeping both | moved to the trash again |
| Restore from the trash (`restore`) | moved to the trash again, a folder's at a time | restored again, keeping both |

- **Several steps**: 20 by default, the oldest going first, or as many as `limits.undoSteps` says (0 for none; see "Limits" in `props.md`). Redoing is possible until another change is made, as in any editor.
- **The steps** (`UndoStep`, `types/undo.ts`, internal) each hold the change (`UndoChange`, public, for the text), the adapter, and the `UndoAction` that undoes it on the undo list, or redoes it on the redo list. Carrying one out makes the action that goes back the other way (rename and rename, `remove` and `create`, `removeCopies` and `copy`, `move` and `move`, `restore` and `trash`).
- **Several adapters**: a move to the trash may go through several, as a search's results of sections on different adapters do, and its step, and its restore's, are one change still: each part of a `trash` or `restore` action names its own adapter (`UndoGroup`, `UndoRestore.adapter`), the step's `adapter` being the first's. So does a copy or move, which may go from one adapter into another's folder (see "Between adapters" in `transfers.md`), or from several: `removeCopies` names the copies' group with the adapter they went into and its `sources` with theirs, `copy` its `sources` and the folder they go into (`UndoTarget`, a folder with its adapter), and each of a `move`'s moves its group and where it goes back to. It holds while every section is served by its part's adapter (`stepSections`, `stepHolds`), the folders it changes are each adapter's (`changedFolders`, `UndoFolders`, the run's `folders`, with each adapter's trash), and `carryOut` checks every part through its own adapter, then acts on each, a folder's or an adapter's at a time, a copy's or move's through the transfer queue, across where the adapters differ. Renames and new folders go through one adapter.
- **What ends the history**: a change made through the file manager that can't be undone clears both lists, so undoing never goes back past it to an older change, which would have to undo it first. That's deleting (for good; `handleDeleted`), emptying the trash, an upload as it starts (`startUpload`), a new folder when the adapter has no `delete`, a copy or move that can't be undone: Replace or Merge was chosen, as what it replaced is gone, the adapter said nothing of what it made, or part of it failed or was called off once under way, as the entry it stopped at may have gone in part (what went before it then goes in as a change of its own, see "Failing partway"), and a move to the trash or a restore that can't be: the adapter said nothing of what it put there, has no `restore` (or `trash`), a restore replaced something or went back to a folder no section shows, or it failed (see `trash.md`). A copy, move or restore that went nowhere, everything skipped or called off before it started, changed nothing and leaves the history as it is.
- Steps hold the entries and folders as the change left them, and are never rewritten as later changes are made: undoing goes back in order, so by the time a step is undone, every change made through the file manager since has been undone, or has ended the history. A step whose section is gone, rooted elsewhere or served by another adapter leaves the history (`heldHistory`, in a layout effect over the sections).

## Checked before it acts

Each undo or redo (`carryOut` in `file-manager.tsx`) lists what it acts on afresh first (`listingOf`, `store/folder-store.ts`, shared with the clipboard's lookup), and only acts when every entry is as the change left it (`asLeft`, `utils/undo.ts`): by its id, with the same kind and name, and for copies about to be deleted, the same size, date modified and count of what's in it, where both say. Entries in the trash are looked for in the listings of every trash section of the adapter (`trashesOf`); with none, the adapter has the final say. Anything changed elsewhere since refuses it all, saying so (`undoChanged`), and the step goes. So does a new folder that isn't empty any more (`undoNotEmpty`), and anything the permissions or a move under way refuse, as a paste or a rename would be (`canPaste`, `folderWritable`, `entriesMoving`, `allows`).

- Deleting is for good, so undoing a copy asks first in the delete dialog (`DeleteRequest.undoesCopy`: "Undo copying 3 items?", "The 3 copies in “Photos” are deleted for good."), as the adapter's `delete` says the user has confirmed. Cancelling puts the step back.
- The adapter failing puts the step back to try again, as long as no change was made meanwhile, which it would otherwise go back on top of, and the notice offers Try again. A copy or move that fails partway is the transfer panel's, with its own Try again, and its step goes, what went before it going on the other list (see "Failing partway").
- **Failing partway, copies and moves**: a copy or move whose adapter reports each entry as it goes (`TransferOptions.onEntryDone`, kept as `TransferItem.went`), or one between adapters, which the file manager reports itself, says which of its entries went before it failed or was called off, and what each became (`wentPairs`, `utils/undo.ts`, as `madePairs` pairs a `TransferResult`). The user's own change ends the history, as the entry it stopped at may have gone in part, then goes in as a change of its own when what went can be undone, a batch's transfers done and those that stopped together (`settleBatch`), the notice saying how many of those asked for went ("Copied 3 of 5 items to “Photos”", `copyPartlyDone`) with Undo; the panel tries the rest again. An undo or redo stopping so puts what went on the other list, as one done does (`putDone`), unless an undo ends after another change was made, and the notice says it failed, its step gone, the panel trying the rest again. One whose adapter reports nothing ends the history.
- **Failing partway, the trash's work**: a move to the trash or a restore carried out in parts, a folder's or an adapter's at a time, that fails after some of them went (`failRunPartway`) leaves those done: what they did goes on the other list, as a run done does, or ends the history when it can't be undone in turn, and only what's left is put back, a step of its own (through its first part's adapter), so Try again does the rest rather than refusing for what's no longer as the change left it. Done at last, what it does joins the step holding what went before, while that's still the latest of its list (`UndoStep.joins`, `joinActions`, `putDone`), so the two are one change again. One failing at its first part is put back whole, as any is, and the adapter's part that failed is listed again with the rest of the run's folders.
- One undo or redo runs at a time (`undoing`); another key press meanwhile does nothing. The folders it changes show the progress bar over the content (`busy`, `changedFolders`, and each adapter's trash for a move to it or a restore, `trashRootIds`), and copies and moves run through the transfer queue and its panel as any do (see `transfers.md`), the batch ending the run (`settleBatch`). A move to the trash and a restore call the adapter themselves, a folder's at a time and an adapter's all at once, holding the entries meanwhile (`startTrashWork`), and what follows is the user's own change's (`applyTrashed`, `applyRestored`, `revealRestored`); one that can't be undone in turn, the adapter saying nothing of what it did, leaves the run (`leaveRun`) and ends the history, the notice saying what was done without a button.
- An undo ending after another change was made leaves nothing to redo, as that change cleared it (`historyEpoch`).
- What it calls once the adapter has answered is as it is by then (`undoTools`, set in a layout effect), as the location or the sections may have changed meanwhile.

## What the adapter says

Copies and moves can only be undone when the adapter says what it made: `copy` and `move` may resolve with a `TransferResult` (`types/adapter.ts`, public), `entries` being the entries as they now are in the target, one for each entry given that went, in their order, under the name each went in by, or report each entry as it goes with what it became (`onEntryDone`), which also tells what went of one that stopped partway. A copy or move between adapters says it itself, when the target's `upload` resolves with each file's entry. So may `trash` and `restore`, with a `TrashResult` of the same shape (see `trash.md`), paired by `madePairs` too, a move to the trash and an undo's restore as kept both. Without it, they can't be undone, since finding them by name could take a file that was there already for the copy, a name kept both being the adapter's to choose. `madePairs` (`utils/undo.ts`) pairs each entry given with what it became: kept both, every entry went, in order; skipped, those that went kept their names; replaced, never.

The transfer queue hands it on as `onEnded`'s `made` (`TransferEnded`, `store/transfer-queue.ts`), or what each entry reported became when the adapter resolved with nothing (`madeBy`), and what a failed or cancelled one did as its item's `went`, so the media manager's queue gets it too. A batch, one paste, drop or pick, or one undo or redo, goes in the history together once its last transfer has ended (`TransferBatch.ended`, `run`).

## Reaching it

- **Keys**: Ctrl+Z, and Shift+Ctrl+Z or Ctrl+Y, with ⌘ on macOS, anywhere in the file manager but in a field typed in, whose own undo it is (`undoDirection`, `utils/shortcut.ts`), Z and Y the keys printed with them on any layout. With nothing to undo, the key is the browser's. A consumer's action bound to them runs instead in the content and the tree, as any shortcut does. They're in the keyboard shortcuts window's General, when anything can be undone (`canUndo`).
- **The main menu**: "Undo rename" and "Redo move" at its top (`undoChange`, `redoChange`), or "Undo" and "Redo" disabled with nothing to, while any section's adapter can undo something (`canUndoWith`) and `undoSteps` isn't 0 (see "The main menu" in `file-manager.md`).
- **`ActionContext.undo` and `redo`**, whatever the context is for, missing with nothing to or while one runs, for an app's own menu item or toolbar, and **`apiRef.undo()` and `redo()`**, returning whether they did anything (see "The API" in `props.md`).

## The notice

`components/notice/notice-bar.tsx`, outside `file-manager/` and importing nothing from it as the media manager shows it too (a finished move, see `media-manager.md`), shows one notice at a time, over the bottom of the content panel, in its middle, above the touch selection bar while it shows (`raised`), as a snackbar does: its message, a button and ✕, set against the window (`--_fm-notice`, see "Colors" in `component-styling.md`), growing in and shrinking away (`data-leaving`, `LEAVE_FOR`), with Show before the button after a restore, which opens a folder the entries went back to that isn't open, them selected, or lists those folders to pick from when there are several, holding the notice while the list is open (`showLabel`, `showPlaces`, `UndoNotice.show`; see "Restoring" in `trash.md`). The list is the kit's `Menu` above the button (`side="top"`), hanging from its end edge by its element direction, which gives the focus back to Show as it closes, and portals out of the notice, so the notice doesn't take the focus in it as lost.

- After a change, it says what it did ("Renamed “a” to “b”", "Moved 3 items to “Photos”", the announcements' text) with Undo; after an undo, "Rename undone" (`undone`) with Redo; after a redo, the change's own text with Undo again; when one did nothing or failed, "Couldn't undo the move" (`undoFailed`, `redoFailed`) with why under it, the adapter's message or the refusal, and Try again when the step was put back.
- It shows while its button's step is the latest of its list, or under way (`offer`), so it never offers to undo what's no longer next: another change replaces it, and the history ending hides it.
- It goes after 8 s (`SHOW_FOR`), counted while the pointer isn't over it and the focus isn't in it, with its ✕, or with Escape in it. Going with the focus in it, it hands the focus to the content; replaced by one without a button while that had the focus, its ✕ takes it. Pressing Undo leaves the focus on the button, which becomes Redo.
- It isn't a live region: screen readers hear the same text from the file manager's announcer (see "Announcements" in `keyboard.md`), and a failure as one sentence, the reason after ": ".
- It's laid out with logical properties (see `rtl.md`) and sized by the content panel, not the viewport. In forced colors, where its background and shadow go, it takes a `CanvasText` outline.

## The playground

The mock adapter's `copy` and `move` resolve with what they made (`insert` returns the node there now), reporting each entry as it lands (`onEntryDone`), and its `upload` with the file's entry, so copies and moves between the server's sections and the Media bucket can be undone too, and its `trash` and `restore` with what they put in the trash and back, so everything can be undone there. Copying Website's `.github` and `docs` together into API service, hidden files shown, stops at `docs`, to see "Copied 1 of 2 items" with Undo. The footer's Undo and Redo call `apiRef.undo()` and `redo()`, and say so in its snackbar when there's nothing to.

## Not yet

- An app's own actions that change the backend, such as "Compress…", can neither add a step nor end the history. Moving to the trash is the file manager's own now (`ActionContext.trash`).
