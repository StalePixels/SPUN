"use client";

import { useActionState } from "react";
import Alert from "react-bootstrap/Alert";
import Badge from "react-bootstrap/Badge";
import Button from "react-bootstrap/Button";
import Form from "react-bootstrap/Form";
import type { NameKind } from "@/lib/reservednames";
import { ActionForm } from "../../ActionForm";
import type { FormState } from "../../actions";
import { Field, FieldRow } from "../../Field";
import { FormError } from "../../FormError";
import { addAdminReservedName, removeAdminReservedName } from "../actions";

const LABELS: Record<NameKind, { field: string; help: string }> = {
  dot: { field: "Dot command name", help: "The name without .dot. Releases may not put a dot command with this name in C:/dot." },
  core: { field: "Core name", help: "The name without .core. Releases may not put a core with this name in /machines." },
};

export function ReservedNames({ kind, builtIn, names }: { kind: NameKind; builtIn: string[]; names: string[] }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(addAdminReservedName.bind(null, kind), {});
  return (
    <>
      {builtIn.length + names.length === 0 ? (
        <p className="text-body-secondary" data-testid={`reserved-${kind}-none`}>No reserved names.</p>
      ) : (
        <ul className="list-group mb-3">
          {builtIn.map((name) => (
            <li key={name} className="list-group-item d-flex align-items-center gap-2" data-testid={`reserved-${kind}-${name}`}>
              <code className="me-auto" data-testid="reserved-name">{name}</code>
              <Badge bg="secondary" data-testid="reserved-built-in">SPUN</Badge>
            </li>
          ))}
          {names.map((name) => (
            <li key={name} className="list-group-item d-flex align-items-center gap-2" data-testid={`reserved-${kind}-${name}`}>
              <code className="me-auto" data-testid="reserved-name">{name}</code>
              <form action={removeAdminReservedName.bind(null, kind, name)}>
                <Button data-testid="reserved-remove" type="submit" variant="outline-danger">
                  Remove
                </Button>
              </form>
            </li>
          ))}
        </ul>
      )}
      <ActionForm action={formAction} state={state} data-testid={`reserved-${kind}-add`}>
        <FormError problem={state.error} />
        {state.saved && <Alert variant="success" data-testid="form-saved">Added.</Alert>}
        <Field controlId={`reserved-${kind}`} label={LABELS[kind].field} help={LABELS[kind].help}>
          <Form.Control data-testid="reserved-add-name" name="name" />
        </Field>
        <FieldRow>
          <Button data-testid="reserved-add-submit" type="submit" disabled={pending}>
            Reserve
          </Button>
        </FieldRow>
      </ActionForm>
    </>
  );
}
