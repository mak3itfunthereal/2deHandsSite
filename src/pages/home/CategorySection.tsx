import type { Category } from "../../types";
import { categories as defaultCategories, GRAY_IMAGE } from "../../utils/marketplace";

export function CategorySection({
  categories = defaultCategories,
  activeCategory,
  onSelectCategory,
  onClearCategory,
}: {
  categories?: Category[];
  activeCategory: string | null;
  onSelectCategory: (categoryName: string) => void;
  onClearCategory: () => void;
}) {
  return (
    <section className="category-section" id="categorieen">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Find your next treasure</span>
          <h2>What are you looking for?</h2>
        </div>
        {activeCategory && (
          <button className="text-button" onClick={onClearCategory} type="button">
            Clear selection
          </button>
        )}
      </div>
      <div className="categories">
        {categories.map((category, index) => (
          <button
            aria-pressed={activeCategory === category.name}
            className={activeCategory === category.name ? "category-active" : ""}
            key={category.name}
            onClick={() => onSelectCategory(category.name)}
            type="button"
          >
            <span className={`category-image category-image-${index}`}>
              <img
                alt=""
                loading="lazy"
                decoding="async"
                width={64}
                height={64}
                src={category.image}
                onError={(e) => {
                  e.currentTarget.src = GRAY_IMAGE;
                }}
              />
            </span>
            <b>{category.name}</b>
          </button>
        ))}
      </div>
    </section>
  );
}
