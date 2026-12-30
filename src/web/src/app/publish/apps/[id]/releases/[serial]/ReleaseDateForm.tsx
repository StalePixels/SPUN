"use client";

import { useActionState, useState } from "react";
import Alert from "react-bootstrap/Alert";
import Button from "react-bootstrap/Button";
import { ActionForm } from "../../../../../ActionForm";
import { saveReleaseDate, type FormState } from "../../../../../actions";
import { Field, FieldRow } from "../../../../../Field";
import { FormError } from "../../../../../FormError";
import { LocalTimeInput } from "../../../../../LocalTimeInput";

export function ReleaseDateForm({ appId, serial, releasedAt }: { appId: string; serial: number; releasedAt: string }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    saveReleaseDate.bind(null, appId, serial),
    {},
  );
  const [utc, setUtc] = useState(releasedAt);
  return (
    <ActionForm action={formAction} state={state}>
      <FormError problem={state.error} />
      {state.saved && <Alert variant="success" data-testid="form-saved">Saved.</Alert>}
      <Field controlId="releaseDate" label="Release date" help="In your time zone. Empty means now.">
        <LocalTimeInput name="releaseDate" utc={utc} onChange={setUtc} testId="release-date-edit" />
      </Field>
      <FieldRow>
        <Button data-testid="release-date-submit" type="submit" disabled={pending}>
          Save
        </Button>
      </FieldRow>
    </ActionForm>
  );
}
