"use client";

import { useActionState } from "react";
import Button from "react-bootstrap/Button";
import type { FormState } from "../../actions";
import { FormError } from "../../FormError";
import { deleteAdminCategory, restoreAdminCategory } from "../actions";

export function CategoryStatus({ id, deleted }: { id: number; deleted: boolean }) {
  const [state, formAction, pending] = useActionState<FormState>(
    (deleted ? restoreAdminCategory : deleteAdminCategory).bind(null, id),
    {},
  );
  return (
    <form action={formAction} data-testid="category-status">
      <FormError problem={state.error} />
      {deleted ? (
        <Button data-testid="category-restore" type="submit" variant="outline-primary" disabled={pending}>
          <i className="bi bi-arrow-counterclockwise me-1" />
          Restore
        </Button>
      ) : (
        <Button data-testid="category-delete" type="submit" variant="outline-danger" disabled={pending}>
          <i className="bi bi-trash me-1" />
          Delete
        </Button>
      )}
    </form>
  );
}
