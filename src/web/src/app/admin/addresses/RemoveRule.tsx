"use client";

import { useActionState } from "react";
import Button from "react-bootstrap/Button";
import type { FormState } from "../../actions";
import { FormError } from "../../FormError";
import { removeAdminIpRule } from "../actions";

export function RemoveRule({ id }: { id: number }) {
  const [state, formAction, pending] = useActionState<FormState>(removeAdminIpRule.bind(null, id), {});
  return (
    <form action={formAction}>
      <FormError problem={state.error} />
      <Button data-testid="rule-remove" type="submit" size="sm" variant="outline-danger" disabled={pending}>
        Remove
      </Button>
    </form>
  );
}
