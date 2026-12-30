"use client";

import { useActionState } from "react";
import Button from "react-bootstrap/Button";
import type { AddressLimit } from "@/lib/addresses";
import type { RuleAction } from "@/lib/networks";
import type { FormState } from "../../actions";
import { FormError } from "../../FormError";
import { clearAdminIpRefusal, setAdminAddressRule } from "../actions";

type Props = { address: string; actions: RuleAction[]; clear?: AddressLimit };

export function AddressButtons({ address, actions, clear }: Props) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(setAdminAddressRule.bind(null, address), {});
  return (
    <form action={formAction}>
      <FormError problem={state.error} />
      <div className="d-flex justify-content-end gap-2">
        {clear && (
          <Button
            data-testid="address-clear"
            type="submit"
            size="sm"
            variant="outline-secondary"
            formAction={clearAdminIpRefusal.bind(null, address, clear)}
            disabled={pending}
          >
            Clear
          </Button>
        )}
        {actions.map((action) => (
          <Button
            key={action}
            data-testid={`address-${action}`}
            type="submit"
            size="sm"
            name="action"
            value={action}
            variant={action === "allow" ? "outline-success" : "outline-danger"}
            disabled={pending}
          >
            {action === "allow" ? "Allow" : "Deny"}
          </Button>
        ))}
      </div>
    </form>
  );
}
