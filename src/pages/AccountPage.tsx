import { useState, type KeyboardEvent } from "react";
import type { Account, LocationPreference, Page, Product, UserProfile } from "../types";
import { products as defaultProducts, userFullName, userInitials } from "../utils/marketplace";
import { Icon, ProductGrid } from "../components/ui";
import { getReviewSummary } from "../utils/reviews";
import { useSellerReviews } from "../hooks/useSellerReviews";
import IdentityReviewPanel from "../components/IdentityReviewPanel";
import ListingReportsPanel from "../components/ListingReportsPanel";

function handleAdminTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
  const tabs = Array.from(
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [],
  );
  const currentIndex = tabs.indexOf(event.currentTarget);
  let nextIndex: number;

  if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabs.length;
  else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
  else if (event.key === "Home") nextIndex = 0;
  else if (event.key === "End") nextIndex = tabs.length - 1;
  else return;

  event.preventDefault();
  tabs[nextIndex]?.focus();
  tabs[nextIndex]?.click();
}

export default function AccountPage({
  setPage,
  favorites,
  toggle,
  user,
  account,
  profileError,
  products = defaultProducts,
  onSelectProduct,
}: {
  setPage: (p: Page) => void;
  favorites: Set<number>;
  toggle: (id: number) => void;
  user: UserProfile;
  account: Account | null;
  profileError?: string;
  products?: Product[];
  onSelectProduct?: (productId: number) => void;
}) {
  const [tab, setTab] = useState<"ads" | "favorites" | "settings">("favorites");
  const [adminReviewTab, setAdminReviewTab] = useState<"reports" | "identity">("reports");
  const [priceAlerts, setPriceAlerts] = useState(true);

  const favoritedProducts = products.filter((p) => favorites.has(p.id));
  const profileReviews = getReviewSummary(useSellerReviews(account?.id).reviews);
  const myAds = products.filter((p) =>
    account?.id != null
      ? p.sellerId === account.id || p.isUserAd
      : p.isUserAd || p.id === 1,
  );

  return (
    <main className="shell account-page">
      <section className="profile-hero">
        <div className="profile-cover" />
        <div className="profile-summary">
          <span className="profile-avatar-large">{userInitials(user)}</span>
          <div>
            <h1>{userFullName(user)}</h1>
            <p>
              {user.city && <><Icon name="pin" size={15} /> {user.city} · </>}
              {account && `Member since ${new Date(account.createdAt).getFullYear()}`}
            </p>
            {user.bio && <p>{user.bio}</p>}
            {profileError && <p role="alert">{profileError}</p>}
            <span className="verified">
              <Icon name="check" size={13} /> {account?.isVerified ? "Account verified" : "Account not verified"}
            </span>
            {user.identityVerificationStatus === "verified" && (
              <span className="identity-verified-badge">
                <Icon name="check" size={13} /> ID verified
              </span>
            )}
            <p className="profile-rating">
              <span className="stars" aria-label={`${profileReviews.average.toFixed(1)} out of 5 stars`}>
                ★★★★★
              </span>{" "}
              {profileReviews.average.toFixed(1)} · {profileReviews.count} reviews
            </p>
          </div>
          <button className="secondary" onClick={() => setPage("settings")}>
            Edit profile
          </button>
        </div>
      </section>

      {account?.role === "admin" && (
        <section className="admin-review-tools" aria-label="Admin review tools">
          <div className="admin-review-tabs" role="tablist" aria-label="Admin review sections">
            <button
              id="admin-reports-tab"
              type="button"
              role="tab"
              aria-selected={adminReviewTab === "reports"}
              aria-controls="admin-reports-panel"
              className="admin-review-tab"
              onClick={() => setAdminReviewTab("reports")}
              onKeyDown={handleAdminTabKeyDown}
            >
              Listing reports
            </button>
            {user.identityDocumentUploadEnabled && (
              <button
                id="admin-identity-tab"
                type="button"
                role="tab"
                aria-selected={adminReviewTab === "identity"}
                aria-controls="admin-identity-panel"
                className="admin-review-tab"
                onClick={() => setAdminReviewTab("identity")}
                onKeyDown={handleAdminTabKeyDown}
              >
                ID reviews
              </button>
            )}
          </div>
          <div
            id="admin-reports-panel"
            className="admin-review-panel"
            role="tabpanel"
            aria-labelledby="admin-reports-tab"
            hidden={adminReviewTab !== "reports"}
          >
            <ListingReportsPanel onSelectProduct={onSelectProduct} />
          </div>
          {user.identityDocumentUploadEnabled && (
            <div
              id="admin-identity-panel"
              className="admin-review-panel"
              role="tabpanel"
              aria-labelledby="admin-identity-tab"
              hidden={adminReviewTab !== "identity"}
            >
              <IdentityReviewPanel />
            </div>
          )}
        </section>
      )}

      <div className="account-layout">
        <nav className="account-nav">
          <button onClick={() => setPage("my-ads")}>
            <Icon name="package" /> My listings ({myAds.length})
          </button>
          <button
            className={tab === "favorites" ? "active" : ""}
            onClick={() => setTab("favorites")}
          >
            <Icon name="heart" /> My favorites ({favorites.size})
          </button>
          <button onClick={() => setPage("settings")}>
            <Icon name="user" /> Account settings
          </button>
        </nav>

        <section className="account-content">
          {tab === "favorites" && (
            <>
              <div className="account-heading">
                <div>
                  <span className="eyebrow">Saved</span>
                  <h2>My favorites ({favorites.size})</h2>
                </div>
                <label className="alert-toggle">
                  <span>Price alerts</span>
                  <input
                    type="checkbox"
                    checked={priceAlerts}
                    onChange={(event) => setPriceAlerts(event.target.checked)}
                  />
                </label>
              </div>

              {favoritedProducts.length > 0 ? (
                <ProductGrid
                  count={favoritedProducts.length}
                  items={favoritedProducts}
                  onOpenProduct={(id) => {
                    if (onSelectProduct) onSelectProduct(id);
                    setPage("detail");
                  }}
                  favorites={favorites}
                  toggle={toggle}
                />
              ) : (
                <div style={{ textAlign: "center", padding: "40px 20px" }}>
                  <Icon name="heart" size={32} />
                  <h3 style={{ marginTop: "12px" }}>No favorites saved yet</h3>
                  <p style={{ color: "var(--muted)" }}>
                    Click the heart on a listing to save it for later.
                  </p>
                  <button
                    className="primary"
                    style={{ marginTop: "12px" }}
                    onClick={() => setPage("search")}
                  >
                    Explore listings
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
