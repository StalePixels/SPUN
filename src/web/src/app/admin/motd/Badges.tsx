import type { MotdState } from "@/lib/motd";

const STATES: Record<MotdState, { label: string; className: string; icon: string }> = {
  draft: { label: "Draft", className: "text-bg-light border", icon: "bi-pencil" },
  public: { label: "Public", className: "text-bg-success", icon: "bi-broadcast" },
  notPublic: { label: "Not public", className: "text-bg-secondary", icon: "bi-eye-slash" },
};

export function MotdStateBadge({ state }: { state: MotdState }) {
  const { label, className, icon } = STATES[state];
  return (
    <span className={`badge ${className}`} data-testid="motd-state" data-state={state}>
      <i className={`bi ${icon} me-1`} />
      {label}
    </span>
  );
}
