import { useEffect, useId, useMemo, useState } from "react";

import { useFormSend } from "../../hooks/use-form-send";
import { useLocale } from "../../hooks/use-locale";
import { isolate, joinIsolated } from "../../utils/bidi";
import { acceptPatterns, acceptsFile, uploadPatterns } from "../../utils/files";
import { FileTypeIcon } from "../icons/file-icon";
import Icon from "../icons/icon";
import Button from "../ui/button";
import CircularProgress from "../ui/circular-progress";
import Text from "../ui/text";
import { FormFailure, MediaFormBody } from "./media-form";
import MediaStep, { StepSend } from "./media-step";
import styles from "./media-upload.module.css";

import type {
    FileAdapter,
    FileEntry,
    FolderContents,
    FolderUpload,
    MediaSection,
    MediaUploadCheck,
    MediaUploadForm,
    UploadPartTarget,
} from "../../types";

interface MediaUploadProps {
    section: MediaSection;
    /** The name of the library or group they go into, as the title says and its back button goes to. */
    levelName: string;
    /** The library's adapter, its own or the media manager's. */
    adapter: FileAdapter;
    /** What was given, as the check before sending sorted it. */
    check: MediaUploadCheck;
    /**
     * What the library asks of the files given: its upload form, for them, or nothing. With folders to
     * make groups of, the step asks the library itself once they're read, of every file they hold too.
     */
    form: MediaUploadForm | null;
    /**
     * The asset whose file the one given is to take the place of, from its view's Replace file, as it
     * was asked for; undefined for an upload. Its way back goes to the asset.
     */
    replacing?: FileEntry;
    /**
     * The asset and the part of it the files given go into, from a property's Upload in its view, with
     * the types the part takes (`PropertyUpload.accept`); undefined for an upload. Its way back goes to
     * the asset.
     */
    intoPart?: UploadPartTarget & { accept?: string };
    onCancel: () => void;
    /**
     * Sends the files, with what the upload form holds, with no form nothing, and the folders to make
     * groups of, as read, those that couldn't be or hold nothing the library takes left out.
     */
    onUpload: (values: Readonly<Record<string, unknown>> | undefined, groups: FolderUpload[]) => void;
}

/** A folder to make a group of, as read for the step: what of it goes, as the upload queue will read it. */
interface ReadGroup {
    status: "reading" | "read" | "unread";
    /** What it holds, once read. */
    contents?: FolderContents;
    /** Its files the library takes, all the way down. */
    files: File[];
    /** Its folders that will be made groups, all the way down. */
    groups: number;
    /** Its files of types the library doesn't take, left out. */
    skipped: number;
    /** It held files, and none the library takes, so there's nothing to make a group for. */
    nothing: boolean;
}

const READING: ReadGroup = { status: "reading", files: [], groups: 0, skipped: 0, nothing: false };

const countAll = (contents: FolderContents): number =>
    contents.folders.reduce((count, folder) => count + countAll(folder), contents.files.length);

/**
 * What of a folder goes, as the upload queue reads it (`toSteps`): its files `accepts` takes, and its
 * folders, but those left with nothing once the rest are left out, unless they were empty to start with.
 * Null for such a folder.
 */
const tally = (
    contents: FolderContents,
    accepts: (file: File) => boolean,
    inside: boolean,
): { files: File[]; groups: number; skipped: number } | null => {
    const files = contents.files.filter(accepts);
    let skipped = contents.files.length - files.length;
    let groups = 0;

    contents.folders.forEach((folder) => {
        const counted = tally(folder, accepts, true);

        skipped += counted?.skipped ?? countAll(folder);

        if (counted) {
            files.push(...counted.files);
            groups += counted.groups + 1;
        }
    });

    const emptied = files.length + groups === 0 && contents.files.length + contents.folders.length > 0;

    return emptied && inside ? null : { files, groups, skipped };
};

/**
 * The step before files are uploaded into a library, in its place, as the asset view is: what's
 * about to go, what's left out and why, and the library's upload form for them, with Cancel and
 * Upload, held back while the form isn't ready and while its `validate` is answered, which refusing keeps
 * this open, saying why; or, with nothing left to send, why, with Close. Shown only when there's
 * something to ask or to say, and always for folders, which it reads first, saying what groups they
 * make, as the upload form is asked of every file they hold. Before a file is put in an asset's place
 * (`replacing`), the same over the asset's view, with Replace; before files go into a part of an asset
 * (`intoPart`), the same over its view, with the part's own form and the types it takes.
 */
const MediaUpload = ({
    section,
    levelName,
    adapter,
    check,
    form,
    replacing,
    intoPart,
    onCancel,
    onUpload,
}: MediaUploadProps) => {
    const { text, describeAccepted, formatSize } = useLocale();
    const noteId = useId();
    const { sending: checking, failure, errors, send, abort } = useFormSend(text.mediaUploadRefused);
    const { files, refused, folders, groups, misnamed } = check;
    const patterns = intoPart ? acceptPatterns(intoPart.accept) : uploadPatterns(section);
    const types = patterns ? describeAccepted(patterns) : "";
    // What takes only those types: the library, or the part, by its property's label.
    const library = isolate(intoPart?.label ?? section.label);
    // The asset the step is over, whose view its way back goes to.
    const over = replacing ?? intoPart?.entry;
    const [reads, setReads] = useState<ReadGroup[]>(() => groups.map(() => READING));
    // The library's patterns as the step showed, which the folders are read by, as an app may hand a new
    // library object every render.
    const [accepts] = useState(() => (file: File) => acceptsFile(patterns, file));

    // The folders are read as the step shows, each told as it comes, so a large one doesn't hold the
    // others' lines back. One that fails is left out.
    useEffect(() => {
        let live = true;

        groups.forEach(({ source }, index) => {
            const settle = (read: ReadGroup) => {
                if (live) {
                    setReads((previous) => previous.map((before, at) => (at === index ? read : before)));
                }
            };

            source.read().then(
                (contents) => {
                    const counted = tally(contents, accepts, false) ?? { files: [], groups: 0, skipped: 0 };
                    const nothing = counted.files.length + counted.groups === 0 && counted.skipped > 0;

                    settle({ status: "read", contents, ...counted, nothing });
                },
                () => settle({ ...READING, status: "unread" }),
            );
        });

        return () => {
            live = false;
        };
    }, [groups, accepts]);

    const reading = reads.some((read) => read.status === "reading");
    const going = reads.filter((read) => read.status === "read" && !read.nothing);
    // Every file to go, those in folders once they're all read, as the upload form is asked of them all.
    const allFiles = useMemo(
        () =>
            groups.length === 0 || reads.some((read) => read.status === "reading")
                ? files
                : [...files, ...reads.flatMap((read) => (read.nothing ? [] : read.files))],
        [files, groups.length, reads],
    );

    // With folders, the library's form is asked once they're all read, of every file to go, and starts
    // from its own defaults; undefined until then.
    const [readForm, setReadForm] = useState<MediaUploadForm | null | undefined>(undefined);
    const [values, setValues] = useState<Record<string, unknown>>(() => ({ ...form?.defaults }));

    if (groups.length > 0 && !reading && readForm === undefined) {
        const made = allFiles.length > 0 ? (section.uploadForm?.(allFiles) ?? null) : null;

        setReadForm(made);
        setValues({ ...made?.defaults });
    }

    const shownForm = groups.length === 0 ? form : (readForm ?? null);
    const sending = files.length > 0 || reading || going.length > 0;
    const params = {
        files: allFiles,
        replacing,
        partOf: intoPart?.entry,
        part: intoPart?.part,
        section,
        adapter,
        values,
        setValues,
        errors,
        index: 0,
        sending: checking,
    };
    const ready = shownForm?.ready?.(params) ?? true;

    // Leaving while it's being checked stops that, and nothing has gone.
    const leave = () => {
        abort();
        onCancel();
    };

    // The folders as read, so the queue doesn't read them again.
    const sentGroups = () =>
        groups.flatMap((upload, index) => {
            const { status, contents, nothing } = reads[index];

            return status === "read" && contents && !nothing
                ? [{ ...upload, source: { name: upload.source.name, read: () => Promise.resolve(contents) } }]
                : [];
        });

    const upload = () => {
        if (shownForm?.validate) {
            send((signal) => shownForm.validate?.(params, { signal }), () => onUpload(values, sentGroups()));
        } else {
            onUpload(shownForm ? values : undefined, sentGroups());
        }
    };

    // What can't go: files and folders left out, and folders that couldn't be read or hold nothing taken.
    const lost = groups.flatMap((upload, index) =>
        reads[index].status === "unread" || reads[index].nothing ? [upload.name] : [],
    );
    const firstName = files[0]?.name ?? groups.find(({ name }) => !lost.includes(name))?.name ?? groups[0]?.name ?? "";

    const uploadTitle = sending
        ? text.uploadTitle(files.length + groups.length - lost.length, isolate(firstName), isolate(levelName))
        : refused.length + misnamed.length + lost.length > 0
          ? text.uploadFailedTitle(
                refused.length + folders.length + misnamed.length + lost.length,
                isolate(refused[0]?.name ?? misnamed[0]?.name ?? lost[0]),
            )
          : text.uploadFoldersFailedTitle(folders.length, isolate(folders[0]?.name ?? ""));
    const partTitle =
        intoPart &&
        (sending
            ? text.mediaPartTitle(files.length, intoPart.label, isolate(intoPart.entry.name))
            : text.mediaPartRefusedTitle(refused.length, intoPart.label, isolate(intoPart.entry.name)));
    const title = replacing
        ? (sending ? text.mediaReplaceTitle : text.mediaReplaceRefusedTitle)(isolate(replacing.name))
        : (partTitle ?? uploadTitle);

    const notes = [
        groups.length > 0 && text.mediaUploadFoldersNote,
        folders.length > 0 &&
            (sending ? text.uploadFoldersLeftOut(folders.length, isolate(folders[0].name)) : text.uploadFoldersOnly),
        refused.length > 0 &&
            (sending
                ? text.uploadTypesLeftOut(refused.length, isolate(refused[0].name), library, types)
                : text.uploadTypesOnly(library, types)),
        misnamed.length > 0 &&
            text.uploadNamesRefused(misnamed.length, isolate(misnamed[0].name), isolate(misnamed[0].reason)),
    ].filter((note): note is string => !!note);

    // What a folder's line says under its name.
    const folderDetail = (upload: FolderUpload, read: ReadGroup) => {
        if (read.status === "reading") {
            return text.uploadPreparing;
        }

        if (read.status === "unread") {
            return text.mediaUploadFolderUnread;
        }

        if (read.nothing) {
            return text.mediaUploadFolderNothing;
        }

        return joinIsolated(
            [
                text.mediaUploadFolderHolds(read.files.length, read.groups),
                upload.mergeInto !== undefined && text.mediaUploadFolderMerged,
                read.skipped > 0 && text.uploadFolderSkipped(read.skipped),
            ].filter((part): part is string => !!part),
        );
    };

    return (
        <MediaStep
            title={title}
            backLabel={over ? text.mediaBackToAsset(isolate(over.name)) : text.mediaBackToLibrary(levelName)}
            onBack={leave}
            note={sending && typeof ready === "string" ? ready : undefined}
            noteId={noteId}
            footer={
                sending ? (
                    <>
                        <Button color="inherit" onClick={leave}>
                            {text.cancel}
                        </Button>
                        <StepSend
                            held={checking || reading || ready !== true}
                            describedBy={typeof ready === "string" && ready ? noteId : undefined}
                            onClick={upload}
                        >
                            {replacing ? text.mediaReplace : text.upload}
                        </StepSend>
                    </>
                ) : (
                    <Button variant="contained" disableElevation onClick={onCancel}>
                        {text.close}
                    </Button>
                )
            }
        >
            {failure && <FormFailure message={failure} />}
            {notes.length > 0 && (
                <div className={styles.notes}>
                    {notes.map((note) => (
                        <Text key={note} variant="body2" color="secondary">
                            {note}
                        </Text>
                    ))}
                </div>
            )}
            {groups.length > 0 && (
                <ul aria-label={text.mediaUploadFolders} className={styles.list}>
                    {groups.map((upload, index) => {
                        const read = reads[index];
                        const left = read.status === "unread" || read.nothing;

                        return (
                            <li key={index} data-left-out={left} className={styles.file}>
                                <Icon name="folder" className={styles.folderIcon} />
                                <div className={styles.folderText}>
                                    <Text noWrap className={styles.fileName}>
                                        {upload.name}
                                    </Text>
                                    <Text variant="caption" noWrap className={styles.folderDetail}>
                                        <bdi>{folderDetail(upload, read)}</bdi>
                                    </Text>
                                </div>
                                {read.status === "reading" ? (
                                    <CircularProgress size={16} aria-label={text.uploadPreparing} />
                                ) : (
                                    !left && (
                                        <Text component="span" className={styles.fileSize}>
                                            <bdi>{formatSize(read.files.reduce((size, file) => size + file.size, 0))}</bdi>
                                        </Text>
                                    )
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
            {files.length > 0 && (
                <ul aria-label={replacing ? text.mediaReplaceNewFile : text.mediaUploadFiles} className={styles.list}>
                    {files.map((file, index) => (
                        <li key={index} className={styles.file}>
                            <FileTypeIcon fileName={file.name} size={24} />
                            <Text noWrap className={styles.fileName}>
                                {file.name}
                            </Text>
                            <Text component="span" className={styles.fileSize}>
                                <bdi>{formatSize(file.size)}</bdi>
                            </Text>
                        </li>
                    ))}
                </ul>
            )}
            {sending && shownForm && (
                <div className={styles.fields}>
                    <MediaFormBody form={shownForm} params={params} />
                </div>
            )}
        </MediaStep>
    );
};

export default MediaUpload;
