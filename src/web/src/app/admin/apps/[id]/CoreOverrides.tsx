"use client";

import { ActionForm } from "../../../ActionForm";
import { useActionState } from "react";
import Alert from "react-bootstrap/Alert";
import Button from "react-bootstrap/Button";
import Form from "react-bootstrap/Form";
import type { FormState } from "../../../actions";
import { Field, FieldRow } from "../../../Field";
import { FormError } from "../../../FormError";
import { addAdminCoreOverride, removeAdminCoreOverride } from "../../actions";

export function CoreOverrides({ appId, names }: { appId: string; names: string[] }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(addAdminCoreOverride.bind(null, appId), {});
  return (
    <>
      {names.length === 0 ? (
        <p className="text-body-secondary" data-testid="core-overrides-none">No overrides.</p>
      ) : (
        <ul className="list-group mb-3">
          {names.map((name) => (
            <li key={name} className="list-group-item d-flex align-items-center gap-2" data-testid={`core-override-${name}`}>
              <code className="me-auto" data-testid="core-override-name">{name}</code>
              <form action={removeAdminCoreOverride.bind(null, appId, name)}>
                <Button data-testid="core-override-remove" type="submit" variant="outline-danger">
                  Remove
                </Button>
              </form>
            </li>
          ))}
        </ul>
      )}
      <ActionForm action={formAction} state={state} data-testid="core-override-add">
        <FormError problem={state.error} />
        {state.saved && <Alert variant="success" data-testid="form-saved">Added.</Alert>}
        <Field
          controlId="coreOverride"
          label="Reserved core"
          help="A core name, without .core. When the name is reserved, this app's releases may still install it to /machines."
        >
          <Form.Control data-testid="core-override-add-name" name="name" />
        </Field>
        <FieldRow>
          <Button data-testid="core-override-add-submit" type="submit" disabled={pending}>
            Add override
          </Button>
        </FieldRow>
      </ActionForm>
    </>
  );
}
