import { useMemo, useRef, useState } from "react";
import type { Category, Page, Product } from "../types";
import { categories as defaultCategories, products as defaultProducts } from "../utils/marketplace";
import {
  CategorySection,
  HeroSection,
  ImpactSection,
  ListingsSection,
  SellBannerSection,
  TrustSection,
} from "./home";

export default function HomePage({
  setPage,
  favorites,
  toggle,
  products = defaultProducts,
  categories = defaultCategories,
  onSelectProduct,
  onSearch,
}: {
  setPage: (page: Page) => void;
  favorites: Set<number>;
  toggle: (id: number) => void;
  products?: Product[];
  categories?: Category[];
  onSelectProduct?: (productId: number) => void;
  onSearch?: (term: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const resultsRef = useRef<HTMLElement>(null);

  const visibleProducts = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("en");
    return products.filter((product) => {
      const matchesQuery =
        !normalizedQuery ||
        `${product.title} ${product.category} ${product.city}`
          .toLocaleLowerCase("en")
          .includes(normalizedQuery);
      const matchesCategory = !activeCategory || product.category === activeCategory;
      return matchesQuery && matchesCategory;
    }).sort(
      (a, b) => (b.top || b.isBoosted ? 1 : 0) - (a.top || a.isBoosted ? 1 : 0),
    );
  }, [activeCategory, query, products]);

  const showResults = () => {
    resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleQuickSearch = (value: string) => {
    setQuery(value);
    setActiveCategory(null);
    showResults();
  };

  return (
    <div className="marketplace">
      <main>
        <HeroSection
          query={query}
          onQueryChange={setQuery}
          onSearch={() => {
            if (onSearch && query.trim()) {
              onSearch(query);
            } else {
              setActiveCategory(null);
              showResults();
            }
          }}
          onQuickSearch={handleQuickSearch}
        />

        <div className="home-content">
          <CategorySection
            categories={categories}
            activeCategory={activeCategory}
            onSelectCategory={(category) => {
              setActiveCategory((current) => (current === category ? null : category));
              showResults();
            }}
            onClearCategory={() => setActiveCategory(null)}
          />

          <ListingsSection
            sectionRef={resultsRef}
            activeCategory={activeCategory}
            query={query}
            visibleProducts={visibleProducts}
            favorites={favorites}
            toggle={toggle}
            setPage={setPage}
            onResetSearch={() => {
              setQuery("");
              setActiveCategory(null);
            }}
            onSelectProduct={onSelectProduct}
          />

          <TrustSection />

          <SellBannerSection setPage={setPage} />

          <ImpactSection />
        </div>
      </main>
    </div>
  );
}
