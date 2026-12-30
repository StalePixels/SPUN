"use client";

import { useActionState } from "react";
import Button from "react-bootstrap/Button";
import type { FormState } from "../../../actions";
import { ActionForm } from "../../../ActionForm";
import { FormError } from "../../../FormError";
import { unpublishAdminMotd } from "../../actions";

export function UnpublishMotd({ id }: { id: number }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(unpublishAdminMotd.bind(null, id), {});
  return (
    <ActionForm action={formAction} state={state} className="mb-4">
      <FormError problem={state.error} />
      <Button data-testid="motd-unpublish" type="submit" variant="outline-danger" disabled={pending}>
        <i className="bi bi-eye-slash me-1" />
        Unpublish
      </Button>
    </ActionForm>
  );
}
