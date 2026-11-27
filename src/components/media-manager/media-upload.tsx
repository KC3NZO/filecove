import { useId, useState } from "react";

import { useFormSend } from "../../hooks/use-form-send";
import { useLocale } from "../../hooks/use-locale";
import { isolate } from "../../utils/bidi";
import { uploadPatterns } from "../../utils/files";
import { FileTypeIcon } from "../icons/file-icon";
import Button from "../ui/button";
import Text from "../ui/text";
import { FormFailure, MediaFormBody } from "./media-form";
import MediaStep, { StepSend } from "./media-step";
import styles from "./media-upload.module.css";

import type { FileAdapter, FileEntry, MediaSection, MediaUploadCheck, MediaUploadForm } from "../../types";

interface MediaUploadProps {
    section: MediaSection;
    /** The name of the library or group they go into, as the title says and its back button goes to. */
    levelName: string;
    /** The library's adapter, its own or the media manager's. */
    adapter: FileAdapter;
    /** What was given, as the check before sending sorted it. */
    check: MediaUploadCheck;
    /** What the library asks of these files: its upload form, for them, or nothing. */
    form: MediaUploadForm | null;
    /**
     * The asset whose file the one given is to take the place of, from its view's Replace file, as it
     * was asked for; undefined for an upload. Its way back goes to the asset.
     */
    replacing?: FileEntry;
    onCancel: () => void;
    /** Sends the files, with what the upload form holds; with no form, nothing. */
    onUpload: (values: Readonly<Record<string, unknown>> | undefined) => void;
}

/**
 * The step before files are uploaded into a library, in its place, as the asset view is: what's
 * about to go, what's left out and why, and the library's upload form for them, with Cancel and
 * Upload, held back while the form isn't ready and while its `validate` is answered, which refusing keeps
 * this open, saying why; or, with nothing left to send, why, with Close. Shown only when there's
 * something to ask or to say. Before a file is put in an asset's place (`replacing`), the same over the
 * asset's view, with Replace.
 */
const MediaUpload = ({ section, levelName, adapter, check, form, replacing, onCancel, onUpload }: MediaUploadProps) => {
    const { text, describeAccepted, formatSize } = useLocale();
    const noteId = useId();
    const [values, setValues] = useState<Record<string, unknown>>(() => ({ ...form?.defaults }));
    const { sending: checking, failure, errors, send, abort } = useFormSend(text.mediaUploadRefused);
    const { files, refused, folders, misnamed } = check;
    const patterns = uploadPatterns(section);
    const types = patterns ? describeAccepted(patterns) : "";
    const library = isolate(section.label);
    const sending = files.length > 0;
    const params = { files, replacing, section, adapter, values, setValues, errors, index: 0, sending: checking };
    const ready = form?.ready?.(params) ?? true;

    // Leaving while it's being checked stops that, and nothing has gone.
    const leave = () => {
        abort();
        onCancel();
    };

    const upload = () => {
        if (form?.validate) {
            send((signal) => form.validate?.(params, { signal }), () => onUpload(values));
        } else {
            onUpload(form ? values : undefined);
        }
    };

    const title = replacing
        ? (sending ? text.mediaReplaceTitle : text.mediaReplaceRefusedTitle)(isolate(replacing.name))
        : sending
          ? text.uploadTitle(files.length, isolate(files[0].name), isolate(levelName))
          : refused.length + misnamed.length > 0
            ? text.uploadFailedTitle(
                  refused.length + folders.length + misnamed.length,
                  isolate((refused[0] ?? misnamed[0]).name),
              )
            : text.uploadFoldersFailedTitle(folders.length, isolate(folders[0]?.name ?? ""));

    const notes = [
        folders.length > 0 &&
            (sending ? text.uploadFoldersLeftOut(folders.length, isolate(folders[0].name)) : text.uploadFoldersOnly),
        refused.length > 0 &&
            (sending
                ? text.uploadTypesLeftOut(refused.length, isolate(refused[0].name), library, types)
                : text.uploadTypesOnly(library, types)),
        misnamed.length > 0 &&
            text.uploadNamesRefused(misnamed.length, isolate(misnamed[0].name), isolate(misnamed[0].reason)),
    ].filter((note): note is string => !!note);

    return (
        <MediaStep
            title={title}
            backLabel={replacing ? text.mediaBackToAsset(isolate(replacing.name)) : text.mediaBackToLibrary(levelName)}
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
                            held={checking || ready !== true}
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
            {sending && (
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
            {sending && form && (
                <div className={styles.fields}>
                    <MediaFormBody form={form} params={params} />
                </div>
            )}
        </MediaStep>
    );
};

export default MediaUpload;
