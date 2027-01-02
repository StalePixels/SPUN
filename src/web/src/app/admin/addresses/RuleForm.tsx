"use client";

import { useActionState } from "react";
import Alert from "react-bootstrap/Alert";
import Button from "react-bootstrap/Button";
import Form from "react-bootstrap/Form";
import { RULE_NOTE_MAX } from "@/lib/rules";
import { ActionForm } from "../../ActionForm";
import type { FormState } from "../../actions";
import { Field, FieldRow } from "../../Field";
import { FormError } from "../../FormError";
import { addAdminIpRule } from "../actions";

export function RuleForm() {
  const [state, formAction, pending] = useActionState<FormState, FormData>(addAdminIpRule, {});
  return (
    <ActionForm action={formAction} state={state} data-testid="rule-add">
      <FormError problem={state.error} />
      {state.saved && <Alert variant="success" data-testid="form-saved">Added. It works within a minute.</Alert>}
      <Field
        controlId="rule-network"
        label="Address or network"
        help="IPv4 or IPv6, such as 203.0.113.7 or 2001:db8::/32. The most specific network wins."
      >
        <Form.Control data-testid="rule-network" name="network" autoComplete="off" />
      </Field>
      <Field controlId="rule-note" label="Note">
        <Form.Control data-testid="rule-note-field" name="note" maxLength={RULE_NOTE_MAX} />
      </Field>
      <Field
        controlId="rule-action"
        label="Rule"
        help="Allow: no rate limits for the address or its users. Deny: the CMS answers 403, and SPUNServer closes the connection."
      >
        <Form.Select data-testid="rule-action" name="action" defaultValue="allow">
          <option value="allow">Allow</option>
          <option value="deny">Deny</option>
        </Form.Select>
      </Field>
      <FieldRow>
        <Button data-testid="rule-submit" type="submit" disabled={pending}>
          Add
        </Button>
      </FieldRow>
    </ActionForm>
  );
}
