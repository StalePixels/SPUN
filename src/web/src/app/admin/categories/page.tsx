import { adminListCategories, requireAdmin } from "@/lib/admin";
import { categoryLabel, checkCategoryParent, formatDay, isoDay } from "@/lib/rules";
import { Breadcrumbs } from "../../Breadcrumbs";
import { CategoryForm } from "./CategoryForm";
import { CategoryStatus } from "./CategoryStatus";

export default async function AdminCategoriesPage() {
  await requireAdmin();
  const rows = await adminListCategories();
  const parentsFor = (id: number | null) =>
    rows.filter((row) => checkCategoryParent(id, row.id, rows) === null).map(({ id, name }) => ({ id, name }));
  return (
    <>
      <Breadcrumbs items={[{ label: "Admin", href: "/admin" }, { label: "Categories" }]} />
      <h1 className="h3 mb-3">Categories</h1>

      <div className="card mb-4" data-testid="category-add">
        <div className="card-header">
          <i className="bi bi-plus-lg me-1" />
          New category
        </div>
        <div className="card-body">
          <CategoryForm parents={parentsFor(null)} />
        </div>
      </div>

      {rows.map((category) => (
        <div key={category.id} className="card mb-4" data-testid={`admin-category-${category.id}`}>
          <div className="card-header d-flex justify-content-between align-items-center">
            <span className={category.deletedAt ? "text-body-secondary" : "fw-medium"}>
              {categoryLabel(category, rows)} <code className="ms-1">/catalogue/{category.slug}</code>
            </span>
            {category.deletedAt && (
              <span className="text-body-secondary" data-testid="category-deleted">
                Deleted {formatDay(isoDay(category.deletedAt))}
              </span>
            )}
          </div>
          <div className="card-body">
            <CategoryForm
              parents={parentsFor(category.id)}
              category={{
                id: category.id,
                slug: category.slug,
                name: category.name,
                parentId: category.parentId,
                installDir: category.installDir,
                specificity: category.specificity,
              }}
            />
            <CategoryStatus id={category.id} deleted={category.deletedAt !== null} />
          </div>
        </div>
      ))}
    </>
  );
}
