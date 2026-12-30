"use client";

import { ActionForm } from "../../../ActionForm";
import { FormError } from "../../../FormError";
import { useActionState, useState } from "react";
import Button from "react-bootstrap/Button";
import Form from "react-bootstrap/Form";
import { megabytesText, VERSION_MAX } from "@/lib/rules";
import { uploadRelease, type UploadState } from "../../../actions";
import { ChangelogField } from "../../../ChangelogField";
import { Field, FieldRow, RequiredNote } from "../../../Field";
import { LocalTimeInput } from "../../../LocalTimeInput";
import { TimeZone } from "../../../TimeZone";

export function UploadForm({
  appId,
  maxBytes,
  upload,
}: {
  appId: string;
  maxBytes: number;
  upload?: (prev: UploadState, formData: FormData) => Promise<UploadState>;
}) {
  const [state, formAction, pending] = useActionState<UploadState, FormData>(
    upload ?? uploadRelease.bind(null, appId),
    {},
  );
  const [tooLarge, setTooLarge] = useState(false);
  const [utc, setUtc] = useState("");
  return (
    <ActionForm action={formAction} state={state} onReset={() => setUtc("")}>
      <FormError problem={state.error} />
      <RequiredNote />
      <Field
        controlId="version"
        label="Version"
        required
        help={
          <>
            For example <code>1.1-beta</code>. No spaces.
          </>
        }
      >
        <Form.Control data-testid="upload-version" name="version" required maxLength={VERSION_MAX} pattern="[A-Za-z0-9_.,#\-]+" />
      </Field>
      <Field controlId="releaseDate" label="Release date" help={<><TimeZone utc={utc} /> Empty means now.</>}>
        <LocalTimeInput name="releaseDate" utc={utc} onChange={setUtc} testId="upload-date" />
      </Field>
      <ChangelogField testId="upload-changelog" />
      <Field controlId="file" label="Zip file" required help={`Up to ${megabytesText(maxBytes)}.`}>
        <Form.Control data-testid="upload-file"
          type="file"
          name="file"
          accept=".zip"
          required
          isInvalid={tooLarge}
          onChange={(event) => {
            const file = (event.target as HTMLInputElement).files?.[0];
            setTooLarge(!!file && file.size > maxBytes);
          }}
        />
        <Form.Control.Feedback type="invalid" data-testid="upload-too-large">
          The file is larger than {megabytesText(maxBytes)}.
        </Form.Control.Feedback>
      </Field>
      <FieldRow>
        <Button data-testid="upload-submit" type="submit" disabled={pending || tooLarge}>
          <i className="bi bi-upload me-1" />
          Upload
        </Button>
      </FieldRow>
    </ActionForm>
  );
}
