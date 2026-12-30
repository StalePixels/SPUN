"use client";

import { ActionForm } from "../../../../../ActionForm";
import { useActionState, useState } from "react";
import Alert from "react-bootstrap/Alert";
import Button from "react-bootstrap/Button";
import Form from "react-bootstrap/Form";
import { VERSION_MAX } from "@/lib/rules";
import type { FormState } from "../../../../../actions";
import { ChangelogField } from "../../../../../ChangelogField";
import { Field, FieldRow, RequiredNote } from "../../../../../Field";
import { FormError } from "../../../../../FormError";
import { LocalTimeInput } from "../../../../../LocalTimeInput";
import { TimeZone } from "../../../../../TimeZone";
import { saveAdminRelease } from "../../../../actions";

// A save with no date stores the time of the save. The field then takes that stored time, so
// the next save does not move it.
export function ReleaseForm({
  appId,
  serial,
  version,
  releasedAt,
  changelog,
}: {
  appId: string;
  serial: number;
  version: string;
  releasedAt: string;
  changelog: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    saveAdminRelease.bind(null, appId, serial),
    {},
  );
  const [utc, setUtc] = useState(releasedAt);
  const [stored, setStored] = useState(releasedAt);
  if (stored !== releasedAt) {
    setStored(releasedAt);
    setUtc(releasedAt);
  }
  return (
    <ActionForm action={formAction} state={state}>
      <FormError problem={state.error} />
      {state.saved && <Alert variant="success" data-testid="form-saved">Saved.</Alert>}
      <RequiredNote />
      <Field controlId="version" label="Version" required>
        <Form.Control
          data-testid="release-edit-version"
          name="version"
          required
          maxLength={VERSION_MAX}
          defaultValue={version}
        />
      </Field>
      <Field controlId="releaseDate" label="Release date" help={<><TimeZone utc={utc} /> Empty means now.</>}>
        <LocalTimeInput name="releaseDate" utc={utc} onChange={setUtc} testId="release-edit-date" />
      </Field>
      <ChangelogField testId="release-edit-changelog" defaultValue={changelog} />
      <FieldRow>
        <Button data-testid="release-edit-submit" type="submit" disabled={pending}>
          Save
        </Button>
      </FieldRow>
    </ActionForm>
  );
}
