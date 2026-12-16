# Plan: add an optional Subcategory level

Status: plan only. No code or database has been changed.

## Goal

```
Category   →  Subcategory (new, optional)  →  Part Type  →  Part
Brakes     →  Front Wheel Brake            →  Brake Pad  →  Bosch pad
Horns      →  (skipped)                    →  Electric Horn → part
```

| Name on screen | Stored in | Today it is called |
|---|---|---|
| Category | `product_categories`, `parent_id` empty | Category |
| Subcategory | `product_categories`, `parent_id` set | does not exist |
| Part Type | `product_masters` | Subcategory / Master |
| Part | `product_items` | Item |

## Rules

1. Only one level of parent. A subcategory cannot have its own subcategory.
2. Category names stay unique across the whole table. Product create, approval and bulk uploads find categories by name, so duplicates would break them. Use "Front Brake Cable", not two rows called "Cable".
3. A Part Type can sit under a Category or a Subcategory.

## What exists today

- Categories are flat. `ProductCategoryService.insertCategoryDetails` rejects `parentCategoryId`.
- `CategoriesSection.jsx` still shows a Parent Category dropdown, so saving with a parent fails.
- The response DTO already has `parentCategoryId` and `parentCategoryName`, always empty.
- I found no API that lists parts by category.
- Backup of 9 December: no categories, part types or global parts. 1,070 store products are pending with no category.

## Step 1: Database

New file `src/main/resources/db/manual/V47__product_subcategory.sql`:

```sql
BEGIN;
ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS parent_id bigint;
ALTER TABLE product_categories
    ADD CONSTRAINT fk_category_parent FOREIGN KEY (parent_id) REFERENCES product_categories (id);
ALTER TABLE product_categories
    ADD CONSTRAINT chk_category_not_own_parent CHECK (parent_id <> id);
CREATE INDEX IF NOT EXISTS idx_category_parent ON product_categories (parent_id);
CREATE INDEX IF NOT EXISTS idx_item_master ON product_items (master_id);
COMMIT;
```

- Production uses `ddl-auto=validate`, so run this before deploying the new backend.
- `application.properties` has `ddl-auto=update`, which may add the column by itself on a developer machine. Still run the script.
- If your database has an old `parent_category_id` column, leave it. Check it is empty.

## Step 2: Backend

| File | Change |
|---|---|
| `Entity/ProductCategory.java` | Add `parent` (lazy, `@JsonIgnore`) |
| `Service/ProductCategoryService.java` | Accept `parentCategoryId`. Parent must exist, be active and have no parent. Fill `parentCategoryId` and `parentCategoryName` in the response |
| `Service/ProductCategoryService.java` (bulk upload) | Read an optional `Parent Category` column |
| `Repostory/ProductMasterRepository.java` | Find a part type in a category and its subcategories |
| `Service/ProductCatalogService.java`, `ProductBulkUploadService.java` | If someone sends Category = Brakes and Part Type = Brake Pad, find the existing one under Front Wheel Brake. Without this, a duplicate part type gets created |
| `Repostory/ProductItemRepository.java` + controller | New `GET /products?categoryId=` with paging |
| `Service/ProductSpecificationService.java` | A subcategory also gets its parent's attributes |
| `Service/CurrentStockService.java` | Filtering by a category includes its subcategories. Filter list also shows categories of approved global parts (today it reads store products only) |
| `Repostory/OrderItemRepository.java` (2 queries) | Top-categories report adds subcategories into their parent |

Parts under a category (one level, so no recursive query needed):

```sql
SELECT i.*
FROM product_categories c
JOIN product_masters m ON m.category_id = c.id
JOIN product_items i   ON i.master_id = m.id
WHERE c.id = :categoryId OR c.parent_id = :categoryId
ORDER BY i.item_name, i.id;
```

## Step 3: Screens

| File | Change |
|---|---|
| `products/CategoriesSection.jsx` | Show categories with subcategories under them. Parent dropdown lists top categories only. Show the server's error message |
| `products/MastersSection.jsx` | Rename to Part Type. Choose Category, then Subcategory if it has one |
| `products/ItemsSection.jsx` | Same two dropdowns, then Part Type |
| `productreqest/ProductSection.jsx` (approval) | Same dropdowns. Pick from the list so typing mistakes don't create duplicates |
| `inventory/CurrentStockSection.jsx` | Category, then Subcategory filter |
| New "Browse parts" view | Click Category → Subcategory → Part Type → parts with stock |

Upload files keep their current `Subcategory` column, which means Part Type, so old files still work. Update the on-screen help text to say so.

## Order of work

| # | Work | Done when |
|---|---|---|
| 1 | Database script | Runs cleanly on a copy of the backup |
| 2 | Category backend and screen | You can create Brakes → Front Wheel Brake |
| 3 | Part type and part screens, uploads | A part saves under a subcategory, no duplicate part types |
| 4 | Parts-by-category API, stock filter, report | Choosing Brakes shows parts from all its subcategories |
| 5 | Browse parts view | A new user reaches a part by clicking |

Steps 1 and 2 are safe on their own: with no parent set, everything behaves as it does today.

## Tests to add

- Reject a third level and a missing or inactive parent.
- Category without subcategories still works.
- Listing by parent includes child parts; listing by child excludes siblings.
- Upload with the parent name does not create a duplicate part type.
- Attributes set on a parent appear for a child.

## Undo

`parent_id` is optional. Reverting the code leaves an unused column and loses nothing. Part types placed under subcategories would show under the subcategory name.

## Questions for you

1. Where should "Browse parts" live: New Sale, Current Stock, or its own page? Suggested: New Sale.
2. Is vehicle selection wanted in the browse view now? It only works once fitment data is entered. Suggested: later.
