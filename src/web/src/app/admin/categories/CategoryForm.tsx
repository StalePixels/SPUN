"use client";

import { ActionForm } from "../../ActionForm";
import { useActionState } from "react";
import Alert from "react-bootstrap/Alert";
import Button from "react-bootstrap/Button";
import Form from "react-bootstrap/Form";
import { CATEGORY_NAME_MAX, CATEGORY_SLUG_MAX, CATEGORY_SPECIFICITY_MAX, INSTALL_DIR_MAX } from "@/lib/rules";
import type { FormState } from "../../actions";
import { Field, FieldRow } from "../../Field";
import { FormError } from "../../FormError";
import { addAdminCategory, saveAdminCategory } from "../actions";

type Props = {
  parents: { id: number; name: string }[];
  category?: { id: number; slug: string; name: string; parentId: number | null; installDir: string; specificity: number };
};

export function CategoryForm({ parents, category }: Props) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    category ? saveAdminCategory.bind(null, category.id) : addAdminCategory,
    {},
  );
  const prefix = category ? `category-${category.id}` : "category-new";
  return (
    <ActionForm action={formAction} state={state}>
      <FormError problem={state.error} />
      {state.saved && <Alert variant="success" data-testid="form-saved">Saved.</Alert>}
      <Field
        controlId={`${prefix}-slug`}
        label="Slug"
        help={`The URL of the category. Lowercase letters, digits and hyphens, up to ${CATEGORY_SLUG_MAX} characters. A change breaks the old URL.`}
      >
        <Form.Control data-testid="category-slug" name="slug" maxLength={CATEGORY_SLUG_MAX} defaultValue={category?.slug} />
      </Field>
      <Field controlId={`${prefix}-name`} label="Name" help={`Up to ${CATEGORY_NAME_MAX} characters.`}>
        <Form.Control data-testid="category-name" name="name" maxLength={CATEGORY_NAME_MAX} defaultValue={category?.name} />
      </Field>
      <Field controlId={`${prefix}-parent`} label="Parent">
        {/* The key: a form reset gives a select its first default, not the saved one. */}
        <Form.Select
          key={category?.parentId}
          data-testid="category-parent"
          name="parent"
          defaultValue={category?.parentId ?? ""}
        >
          <option value="">None</option>
          {parents.map((parent) => (
            <option key={parent.id} value={parent.id}>
              {parent.name}
            </option>
          ))}
        </Form.Select>
      </Field>
      <Field
        controlId={`${prefix}-install-dir`}
        label="Install directory"
        help={`Suggested to an app in this category. Up to ${INSTALL_DIR_MAX} characters. A top-level category must have one. An empty one in a sub-category means its parent's, with the parent's specificity.`}
      >
        <Form.Control
          data-testid="category-install-dir"
          name="installDir"
          defaultValue={category?.installDir}
        />
      </Field>
      <Field
        controlId={`${prefix}-specificity`}
        label="Specificity"
        help={`0 to ${CATEGORY_SPECIFICITY_MAX}. When an app has several categories, the directory of the highest specificity is suggested; on a tie, the longest directory.`}
      >
        <Form.Control
          data-testid="category-specificity"
          name="specificity"
          inputMode="numeric"
          defaultValue={category?.specificity ?? 0}
        />
      </Field>
      <FieldRow>
        <Button data-testid="category-submit" type="submit" disabled={pending}>
          {category ? "Save" : "Add category"}
        </Button>
      </FieldRow>
    </ActionForm>
  );
}
