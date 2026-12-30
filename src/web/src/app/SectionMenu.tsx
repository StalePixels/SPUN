import Link from "next/link";

export type Section = { href: string; key: string; label: string; testId?: string };

// Tabs for the pages of one area. Test ids are <id> and <item>-<key>, unless a section sets its own.
export function SectionMenu({
  id,
  item = id,
  label,
  sections,
  active,
  above = null,
  variant = "tabs",
  className = "mb-4",
}: {
  id: string;
  item?: string;
  label: string;
  sections: readonly Section[];
  active: string | null;
  // The section that the open page is under, when it has none of its own here.
  above?: string | null;
  variant?: "tabs" | "pills";
  className?: string;
}) {
  return (
    <nav className={`nav nav-${variant} ${className}`} aria-label={label} data-testid={id}>
      {sections.map((section) => (
        <Link
          key={section.href}
          href={section.href}
          data-testid={section.testId ?? `${item}-${section.key}`}
          className={`nav-link${section.key === active || section.key === above ? " active" : ""}`}
          aria-current={section.key === active ? "page" : section.key === above ? "true" : undefined}
        >
          {section.label}
        </Link>
      ))}
    </nav>
  );
}
