"use client";

import { useActionState, useState } from "react";
import Button from "react-bootstrap/Button";
import Form from "react-bootstrap/Form";
import { MOTD_MAX, type MotdState } from "@/lib/motd";
import type { FormState } from "../../actions";
import { ActionForm } from "../../ActionForm";
import { Field, FieldRow } from "../../Field";
import { FormError } from "../../FormError";
import { MotdPreview } from "./MotdPreview";

export function MotdForm({
  save,
  text: stored,
  motdState,
}: {
  save: (state: FormState, formData: FormData) => Promise<FormState>;
  text: string;
  motdState: MotdState;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(save, {});
  const [text, setText] = useState(stored);
  return (
    <ActionForm action={formAction} state={state}>
      <FormError problem={state.error} />
      <Field
        controlId="text"
        label="Message"
        help={`Up to ${MOTD_MAX} characters: ASCII except ^ and the backquote, the boxes and blocks of CP437, and ↑ £ © Ç ü é ½ ¼ ¡ « »`}
      >
        <Form.Control
          as="textarea"
          rows={12}
          data-testid="motd-text"
          name="text"
          maxLength={MOTD_MAX}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
      <FieldRow>
        <MotdPreview text={text} />
      </FieldRow>
      <FieldRow>
        <div className="d-flex gap-2">
          <Button
            data-testid="motd-save"
            type="submit"
            name="intent"
            value="save"
            variant={motdState === "public" ? "primary" : "outline-primary"}
            disabled={pending}
          >
            {motdState === "draft" ? "Save draft" : "Save"}
          </Button>
          {motdState !== "public" && (
            <Button data-testid="motd-publish" type="submit" name="intent" value="publish" disabled={pending}>
              Publish
            </Button>
          )}
        </div>
      </FieldRow>
    </ActionForm>
  );
}
