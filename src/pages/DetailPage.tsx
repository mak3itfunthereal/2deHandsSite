import { useEffect, useMemo, useState } from "react";
import type { ListingReportReason, MarketplaceOrder, Page, Product } from "../types";
import { products as defaultProducts } from "../utils/marketplace";
import { Icon, ProductGrid, RowTitle } from "../components/ui";
import { FALLBACK_IMAGE } from "../components/ProductCard";
import { getReviewSummary, reviewErrorMessage } from "../utils/reviews";
import { reviewApi, useSellerReviews } from "../hooks/useSellerReviews";
import { ApiError } from "../api/client";

function listingReportErrorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Log in to report this listing.";
    if (error.status === 404) return "This listing could not be found.";
    if (error.status === 409) return "You have already reported this listing.";
  }
  return "We couldn't send your report. Please try again.";
}

function checkoutErrorMessage(error: unknown) {
  if (!(error instanceof ApiError)) {
    return "We couldn't place the order. Please try again.";
  }
  if (error.status === 401) return "Log in to complete your purchase.";
  if (error.status === 403) return "You can't purchase your own listing.";
  if (error.status === 404) return "This listing is no longer available.";
  if (error.status === 409) return "This listing has already been sold.";
  return "We couldn't place the order. Please try again.";
}
import type { Page, Product, SellerProfile } from "../types";
import { rawApiClient } from "../api";
import { products as defaultProducts } from "../utils/marketplace";
import { Icon, ProductGrid, RowTitle } from "../components/ui";
import { FALLBACK_IMAGE } from "../components/ProductCard";
import { getThumbnailUrl } from "../api/images";

export default function DetailPage({
  setPage,
  productId,
  products = defaultProducts,
  favorite,
  toggle,
  onStartChat,
  onSelectProduct,
  onBuyProduct,
  onAddBid,
  onSubmitReview,
  isLoggedIn,
  onReportListing,
}: {
  setPage: (p: Page) => void;
  productId?: number | null;
  products?: Product[];
  favorite: boolean;
  toggle: () => void;
  onStartChat?: (product: Product, initialMessage?: string) => void;
  onSelectProduct?: (productId: number) => void;
  onBuyProduct: (productId: number) => Promise<MarketplaceOrder>;
  onAddBid?: (
    productId: number,
    bid: { id: string; bidderName: string; amount: number; time: string },
  ) => void;
  onSubmitReview?: () => void;
  isLoggedIn: boolean;
  onReportListing?: (listingId: number, reason: ListingReportReason) => Promise<void>;
}) {
  const product = useMemo(() => {
    if (productId != null) {
      const found = products.find((p) => p.id === productId);
      if (found) return found;
    }
    return products[0];
  }, [productId, products]);

  const [offer, setOffer] = useState(false);
  const [offerAmount, setOfferAmount] = useState(() =>
    product?.priceAmount ? String(Math.round(product.priceAmount * 0.9)) : "100",
  );
  const [offerMessage, setOfferMessage] = useState("");
  const [maxAutoBid, setMaxAutoBid] = useState("");
  const [toast, setToast] = useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ListingReportReason | "">("");
  const [reportError, setReportError] = useState("");
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [sellerResult, setSellerResult] = useState<{ id: number; profile?: SellerProfile; error?: string } | null>(null);

  useEffect(() => {
    const id = product?.sellerId;
    if (id == null) return;
    let active = true;
    setSellerResult(null);
    rawApiClient.getSellerProfile(id).then((profile) => {
      if (active) setSellerResult({ id, profile });
    }).catch(() => {
      if (active) setSellerResult({ id, error: "Unable to load seller details." });
    });
    return () => { active = false; };
  }, [product?.sellerId]);

  const seller = sellerResult?.id === product?.sellerId ? sellerResult?.profile : undefined;
  const sellerError = sellerResult?.id === product?.sellerId ? sellerResult?.error : undefined;

  // Checkout states
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutSuccess, setCheckoutSuccess] = useState(false);
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [checkoutUnavailable, setCheckoutUnavailable] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [orderReference, setOrderReference] = useState("");
  const [orderId, setOrderId] = useState<number | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [reviewSaving, setReviewSaving] = useState(false);

  const highestBid = useMemo(() => {
    if (!product?.bids || product.bids.length === 0) return 0;
    const validBids = product.bids.filter(
      (b) => b.status !== "rejected" && b.status !== "declined" && b.status !== "retracted",
    );
    if (validBids.length === 0) return 0;
    return Math.max(...validBids.map((b) => b.amount));
  }, [product?.bids]);

  const sellerName = product?.sellerName || "Seller 1";
  const sellerReviews = useSellerReviews(product?.sellerId);
  const reviewSummary = getReviewSummary(sellerReviews.reviews);
  const acceptedBidAmount = useMemo(() => {
    const accepted = product?.bids?.find((b) => b.status === "accepted");
    return accepted?.amount;
  }, [product?.bids]);

  const itemPrice = acceptedBidAmount || product?.priceAmount || 100;
  const shippingCost = deliveryMethod === "shipping" ? 4.95 : 0;
  const buyerProtectionCost = 0.99;
  const totalAmount = (itemPrice + shippingCost + buyerProtectionCost).toFixed(2);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOffer(false);
    };
    if (offer) {
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }
  }, [offer]);

  useEffect(() => {
    if (!reportOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !reportSubmitting) setReportOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [reportOpen, reportSubmitting]);

  useEffect(() => {
    if (product?.priceAmount) {
      setOfferAmount(String(Math.round(product.priceAmount * 0.9)));
    }
  }, [product]);

  const galleryImages = useMemo(() => {
    if (product?.images && product.images.length > 0) {
      return product.images;
    }
    return product ? [product.image] : [];
  }, [product]);

  const currentImage = galleryImages[selectedImageIndex] || product?.image || "";

  const similarProducts = useMemo(() => {
    if (!product) return [];
    return products.filter((p) => p.id !== product.id && p.category === product.category);
  }, [products, product]);

  const handleStartChat = () => {
    if (!product) return;
    if (onStartChat) {
      onStartChat(product);
    }
    setPage("chat");
  };

  const handleReportSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!product || !reportReason || !onReportListing || reportSubmitting) return;

    // Submit the listing ID and selected reason; show confirmation on success or an error on failure.
    setReportSubmitting(true);
    setReportError("");
    try {
      await onReportListing(product.id, reportReason);
      setReportSubmitted(true);
    } catch (error) {
      setReportError(listingReportErrorMessage(error));
    } finally {
      setReportSubmitting(false);
    }
  };

  const handleSendOffer = async () => {
    if (!product) return;
    const bidVal = Number(offerAmount) || 0;
    const maxVal = Number(maxAutoBid);
    const msg = `I offer €${offerAmount}.${offerMessage ? ` ${offerMessage}` : ""}`;
    setOffer(false);
    setMaxAutoBid("");
    if (onAddBid && bidVal > 0) {
      await onAddBid(product.id, {
        id: `bid-${Date.now()}`,
        bidderName: "You",
        amount: bidVal,
        time: "Just now",
        ...(Number.isFinite(maxVal) && maxVal > bidVal ? { maxAmount: maxVal } : {}),
      });
    }
    if (onStartChat) {
      onStartChat(product, msg);
    } else {
      setPage("chat");
    }
  };

  const handleCheckoutConfirm = async () => {
    if (!product || checkoutSubmitting) return;
    setCheckoutSubmitting(true);
    setCheckoutError("");
    try {
      const order = await onBuyProduct(product.id);
      setOrderId(order.id);
      setOrderReference(String(order.id));
      setCheckoutSuccess(true);
    } catch (error) {
      setCheckoutError(checkoutErrorMessage(error));
      setCheckoutUnavailable(error instanceof ApiError && error.status === 409);
    } finally {
      setCheckoutSubmitting(false);
    }
  };

  const handleSubmitReview = async () => {
    if (!product || !reviewRating || !reviewComment.trim() || reviewSaving) return;
    if (orderId == null) {
      setReviewError("This purchase has no order number yet, so the review cannot be saved.");
      return;
    }
    setReviewSaving(true);
    setReviewError("");
    try {
      await reviewApi.submitReview(orderId, reviewRating, reviewComment.trim());
    } catch (error) {
      setReviewError(reviewErrorMessage(error));
      return;
    } finally {
      setReviewSaving(false);
    }
    sellerReviews.reload();
    onSubmitReview?.();
    setReviewOpen(false);
    setReviewRating(0);
    setReviewComment("");
  };

  if (!product) {
    return (
      <main className="shell detail-page" style={{ padding: "80px 20px", textAlign: "center" }}>
        <h2>Listing not found</h2>
        <p style={{ color: "var(--muted)", margin: "12px 0 24px" }}>
          This listing may have been removed or is no longer available.
        </p>
        <button className="primary" onClick={() => setPage("search")}>
          View other listings
        </button>
      </main>
    );
  }

  return (
    <main className="shell detail-page">
      <div className="breadcrumbs">
        <button onClick={() => setPage("home")}>Home</button>
        <Icon name="chevron" size={14} />
        <button onClick={() => setPage("search")}>{product.category}</button>
        <Icon name="chevron" size={14} />
        <span>{product.title}</span>
      </div>

      <div className="detail-layout">
        <div className="gallery">
          <div className="gallery-main">
            <img
              src={currentImage}
              alt={product.title}
              width={640}
              height={480}
              decoding="async"
              fetchPriority="high"
              onError={(e) => {
                e.currentTarget.src = FALLBACK_IMAGE;
              }}
            />
            <span>
              {selectedImageIndex + 1} / {galleryImages.length}
            </span>
          </div>
          {galleryImages.length > 1 && (
            <div className="thumbs">
              {galleryImages.map((imgSrc, i) => (
                <button
                  className={i === selectedImageIndex ? "selected" : ""}
                  key={i}
                  onClick={() => setSelectedImageIndex(i)}
                  type="button"
                >
                  <img
                    src={product.thumbnails?.[i] || getThumbnailUrl(imgSrc)}
                    alt=""
                    width={80}
                    height={60}
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_IMAGE;
                    }}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        <aside className="buy-card">
          <div className="detail-labels">
            {product.top && <span className="top-tag">Featured listing</span>}
            <span className="condition">{product.state}</span>
            {product.auctionEndAt && product.adStatus !== "sold" && (
              <span className="condition">
                Ends {new Date(product.auctionEndAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              </span>
            )}
          </div>
          <h1>{product.title}</h1>
          <p className="detail-location">
            <Icon name="pin" size={17} />
            {product.city} · {product.distance || "nearby"}
          </p>
          <strong className="detail-price">{product.price}</strong>
          <span className="nego">Negotiable</span>
          {product.adStatus === "sold" ? (
            <div style={{ margin: "16px 0", textAlign: "center" }}>
              <span
                style={{
                  display: "inline-block",
                  background: "rgba(220, 38, 38, 0.12)",
                  color: "#dc2626",
                  fontWeight: 700,
                  fontSize: "14px",
                  padding: "8px 16px",
                  borderRadius: "8px",
                  width: "100%",
                }}
              >
                This item has been sold
              </span>
            </div>
          ) : (
            <>
              <button
                className="primary buy-now"
                onClick={() => {
                  setCheckoutSuccess(false);
                  setCheckoutUnavailable(false);
                  setCheckoutError("");
                  setCheckoutOpen(true);
                }}
              >
                Buy now with Buyer Protection
              </button>
              <span className="buyer-protection-badge">
                <Icon name="shield" size={15} />
                Buyer Protection
              </span>
            </>
          )}

          <div className="two-buttons">
            <button className="secondary" onClick={handleStartChat}>
              <Icon name="message" />
              Send a message
            </button>
            <button
              className="secondary"
              onClick={() => setOffer(true)}
              disabled={product.adStatus === "sold"}
            >
              Make an offer
            </button>
          </div>

          {/* Bid overview */}
          <div className="bids-card">
            <div className="bids-header">
              <b>Offers ({product.bids?.length || 0})</b>
              {highestBid > 0 && (
                <span className="highest-bid-badge">Highest offer: €{highestBid}</span>
              )}
            </div>
            {product.bids && product.bids.length > 0 ? (
              <ul className="bids-list">
                {product.bids.slice(0, 3).map((b) => (
                  <li key={b.id}>
                    <div>
                      <b style={{ display: "block" }}>{b.bidderName}</b>
                      <small>{b.time}</small>
                    </div>
                    <strong>€ {b.amount}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p style={{ margin: 0, fontSize: "13px", color: "var(--muted)" }}>
                No offers yet. Be the first to make one!
              </p>
            )}
          </div>
          <div className="minor-actions">
            <button onClick={toggle}>
              <Icon name="heart" fill={favorite ? "currentColor" : "none"} />
              {favorite ? "Saved" : "Save"}
            </button>
            <button
              onClick={() => {
                if (navigator.clipboard) {
                  void navigator.clipboard.writeText(window.location.href);
                }
              }}
            >
              <Icon name="share" />
              Share
            </button>
          </div>
          <button
            className="report-listing-button"
            onClick={() => {
              // Only signed-in users can open the report form.
              if (!isLoggedIn) {
                setPage("login");
                return;
              }
              setReportReason("");
              setReportError("");
              setReportSubmitted(false);
              setReportOpen(true);
            }}
            type="button"
          >
            <Icon name="flag" size={16} />
            {isLoggedIn ? "Report this ad" : "Log in to report"}
          </button>
          <div className="protection">
            <Icon name="shield" size={27} />
            <div>
              <b>Buyer Protection</b>
              <p>Buyer Protection details are shown before you place an order.</p>
            </div>
            <Icon name="chevron" size={18} />
          </div>
        </aside>
      </div>

      <div className="detail-below">
        <div className="description-card">
          <h2>About this item</h2>
          <div className="specs">
            <p>
              <span>Category</span>
              <b>{product.category}</b>
            </p>
            <p>
              <span>Condition</span>
              <b>{product.state}</b>
            </p>
            <p>
              <span>{seller?.city ? "Location" : "Listing location"}</span>
              <b>{product.city}</b>
            </p>
            <p>
              <span>Posted</span>
              <b>{product.createdAt || "Recent"}</b>
            </p>
          </div>
          <h3>Description</h3>
          <p>
            {product.description ||
              `For sale: ${product.title} in "${product.state}" condition. Pick up in ${product.city} or arrange shipping.`}
          </p>
          <hr />
          <div className="meta">
            <span>Posted {product.createdAt || "recent"}</span>
            <span>184 views</span>
            <span>23 favorites</span>
          </div>
        </div>

        <div className="seller-card">
          <div className="seller-top">
            <span className="seller-avatar">{seller?.name.slice(0, 2).toUpperCase() || product.sellerInitials || "?"}</span>
            <div>
              <h3>{product.sellerName || "Seller 1"}</h3>
              <p>
                <span className="stars" aria-label={`${reviewSummary.average.toFixed(1)} out of 5 stars`}>
                  {"★★★★★"}
                </span>{" "}
                {reviewSummary.average.toFixed(1)} · {reviewSummary.count} reviews
              </p>
              <h3>{seller?.name || product.sellerName || "Seller"}</h3>
              {seller && <p>{seller.rating === null ? "No rating yet" : `${seller.rating.toFixed(1)} / 5`} · {seller.reviewCount} reviews</p>}
            </div>
            {(seller ? seller.isVerified : product.sellerVerified === true) && (
              <span className="verified">
                <Icon name="check" size={13} />
                Verified
              </span>
            )}
          </div>
          {product.sellerId != null && sellerResult?.id !== product.sellerId && <p role="status">Loading seller details...</p>}
          {sellerError && <p role="alert">{sellerError}</p>}
          {seller?.bio && <p>{seller.bio}</p>}
          <ul>
            {seller && <li>
              <span>Member since</span>
              <b>{new Date(seller.joinedAt).getFullYear()}</b>
            </li>}
            {(seller?.city || product.city) && <li>
              <span>Location</span>
              <b>{seller?.city || product.city}</b>
            </li>}
          </ul>
          <button className="secondary" onClick={handleStartChat}>
            Send a message
          </button>
        </div>
      </div>

      {similarProducts.length > 0 && (
        <section className="detail-more">
          <RowTitle title={`Meer in ${product.category}`} />
          <ProductGrid
            count={4}
            items={similarProducts}
            onOpenProduct={(id) => {
              if (onSelectProduct) onSelectProduct(id);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            favorites={new Set()}
            toggle={() => {}}
          />
        </section>
      )}

      {offer && (
        <div className="modal-backdrop" onClick={() => setOffer(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setOffer(false)}>
              <Icon name="close" />
            </button>
            <span className="eyebrow">Make an offer</span>
              <h2>What would you like to offer for {product.title}?</h2>
              <p>Asking price: {product.price}</p>
            <label>
              Your offer
              <div className="offer-input">
                <span>€</span>
                <input
                  autoFocus
                  value={offerAmount}
                  onChange={(e) => setOfferAmount(e.target.value)}
                  type="number"
                />
              </div>
            </label>
            <div className="offer-chips">
              {(() => {
                const base = product.priceAmount || 100;
                const chips = [
                  Math.max(10, Math.round(base * 0.7)),
                  Math.max(15, Math.round(base * 0.8)),
                  Math.max(20, Math.round(base * 0.9)),
                  base,
                ];
                return chips.map((x) => (
                  <button key={x} onClick={() => setOfferAmount(String(x))} type="button">
                    € {x}
                  </button>
                ));
              })()}
            </div>
            <label>
              Max auto-bid limit (optional)
              <div className="offer-input">
                <span>€</span>
                <input
                  value={maxAutoBid}
                  onChange={(e) => setMaxAutoBid(e.target.value)}
                  placeholder="Auto-raise up to..."
                  type="number"
                />
              </div>
            </label>
            <label>
              Message (optional)
              <textarea
                value={offerMessage}
                onChange={(e) => setOfferMessage(e.target.value)}
                placeholder="e.g. when you can pick it up..."
              />
            </label>
            <button className="primary" onClick={handleSendOffer}>
              Send offer via chat
            </button>
          </div>
        </div>
      )}

      {reportOpen && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!reportSubmitting) setReportOpen(false);
          }}
        >
          <div
            className="modal report-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-listing-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              className="modal-close"
              onClick={() => setReportOpen(false)}
              disabled={reportSubmitting}
              type="button"
              aria-label="Close report dialog"
            >
              <Icon name="close" />
            </button>
            {!reportSubmitted ? (
              <>
                <span className="eyebrow">Help keep the marketplace safe</span>
                <h2 id="report-listing-title">Report this ad</h2>
                <p>Choose the reason that best describes this listing.</p>
                <form onSubmit={handleReportSubmit}>
                  <label>
                    Reason
                    <select
                      autoFocus
                      value={reportReason}
                      onChange={(event) => {
                        const reason = event.target.value;
                        if (
                          reason === "" ||
                          reason === "scam" ||
                          reason === "fake" ||
                          reason === "offensive"
                        ) {
                          setReportReason(reason);
                        }
                      }}
                      required
                    >
                      {/* These values are the supported ListingReportReason options. */}
                      <option value="">Choose a reason...</option>
                      <option value="scam">Scam</option>
                      <option value="fake">Fake or misleading listing</option>
                      <option value="offensive">Offensive content</option>
                    </select>
                  </label>
                  {reportError && (
                    <p className="report-error" role="alert">
                      {reportError}
                    </p>
                  )}
                  <div className="report-modal-actions">
                    <button
                      className="secondary"
                      onClick={() => setReportOpen(false)}
                      disabled={reportSubmitting}
                      type="button"
                    >
                      Cancel
                    </button>
                    <button
                      className="primary"
                      type="submit"
                      disabled={!reportReason || reportSubmitting}
                    >
                      {reportSubmitting ? "Sending..." : "Send report"}
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <div className="report-success" role="status">
                <span className="eyebrow">Report received</span>
                <h2 id="report-listing-title">Thank you for letting us know.</h2>
                <p>Our moderation team will review this listing.</p>
                <button className="primary" onClick={() => setReportOpen(false)} type="button">
                  Close
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Purchase confirmation */}
      {checkoutOpen && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!checkoutSubmitting) setCheckoutOpen(false);
          }}
        >
          <div
            className="modal checkout-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="purchase-dialog-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close"
              onClick={() => setCheckoutOpen(false)}
              type="button"
              disabled={checkoutSubmitting}
              aria-label="Close purchase dialog"
            >
              <Icon name="close" />
            </button>

            {!checkoutSuccess ? (
              <>
                <span className="buyer-protection-badge">
                  <Icon name="shield" size={15} /> Buyer Protection
                </span>
                <h2 id="purchase-dialog-title">Confirm your purchase</h2>
                <p>Review the listing details before placing your order.</p>

                <div className="checkout-product-preview">
                  <img
                    src={product.thumbnail || product.image}
                    alt={product.title}
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_IMAGE;
                    }}
                  />
                  <div>
                    <b style={{ fontSize: "14px", display: "block" }}>{product.title}</b>
                    <span style={{ color: "var(--primary)", fontWeight: 700 }}>{product.price}</span>
                    <small style={{ display: "block", color: "var(--muted)", marginTop: "2px" }}>
                      Seller: {product.sellerName || "Seller 1"} ({product.city})
                    </small>
                  </div>
                </div>
                <p className="checkout-note">
                  This creates an order and marks the listing as sold. No payment is processed here.
                </p>
                {checkoutError && (
                  <p className="checkout-error" role="alert">
                    {checkoutError}
                  </p>
                )}
                <div className="checkout-actions">
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => setCheckoutOpen(false)}
                    disabled={checkoutSubmitting}
                  >
                    Cancel
                  </button>
                  <button
                    className="primary"
                    type="button"
                    onClick={handleCheckoutConfirm}
                    disabled={checkoutSubmitting || checkoutUnavailable}
                  >
                    {checkoutSubmitting
                      ? "Placing order..."
                      : checkoutUnavailable
                        ? "Listing unavailable"
                        : "Confirm purchase"}
                  </button>
                </div>
              </>
            ) : (
              <div className="checkout-success-view">
                <span className="checkout-success-icon">
                  <Icon name="check" size={32} />
                </span>
                <span className="eyebrow" style={{ color: "#16a34a" }}>
                  Order placed
                </span>
                <h2>Purchase confirmed</h2>
                <p style={{ margin: "10px 0 16px", color: "var(--muted)", fontSize: "14px" }}>
                  Order number: <b>{orderReference}</b>
                </p>
                <div
                  style={{
                    background: "var(--canvas)",
                    border: "1px solid var(--line)",
                    borderRadius: "10px",
                    padding: "14px",
                    margin: "16px 0 24px",
                    textAlign: "left",
                    fontSize: "13px",
                  }}
                >
                  <p style={{ margin: "0 0 6px" }}>
                    <b>What happens next?</b>
                  </p>
                  <p style={{ margin: 0, color: "var(--muted)" }}>
                    The listing is marked sold. Contact {sellerName} to arrange the exchange.
                    Payment is not collected by this prototype.
                  </p>
                </div>
                <div style={{ display: "flex", gap: "10px", justifyContent: "center" }}>
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => {
                      setCheckoutOpen(false);
                      setPage("home");
                    }}
                  >
                    Go to home
                  </button>
                  <button
                    className="primary"
                    type="button"
                    onClick={() => {
                      setCheckoutOpen(false);
                      handleStartChat();
                    }}
                  >
                    Chat with seller
                  </button>
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => {
                      setCheckoutOpen(false);
                      setReviewOpen(true);
                    }}
                    disabled={orderId == null}
                  >
                    Rate seller
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {reviewOpen && (
        <div className="modal-backdrop" onClick={() => setReviewOpen(false)}>
          <div className="modal review-modal" onClick={(event) => event.stopPropagation()}>
            <button className="modal-close" onClick={() => setReviewOpen(false)} type="button">
              <Icon name="close" />
            </button>
            <span className="eyebrow">Deal completed</span>
            <h2>How was your experience?</h2>
            <p>Rate {sellerName} and help other buyers make a confident choice.</p>
            <div className="review-stars" role="radiogroup" aria-label="Seller rating">
              {[1, 2, 3, 4, 5].map((rating) => (
                <button
                  key={rating}
                  type="button"
                  className={rating <= reviewRating ? "selected" : ""}
                  aria-label={`${rating} star${rating === 1 ? "" : "s"}`}
                  aria-pressed={rating === reviewRating}
                  onClick={() => setReviewRating(rating)}
                >
                  <Icon name="star" size={32} fill={rating <= reviewRating ? "currentColor" : "none"} />
                </button>
              ))}
            </div>
            <label>
              Short review
              <textarea
                value={reviewComment}
                onChange={(event) => setReviewComment(event.target.value)}
                placeholder="What went well?"
                maxLength={300}
              />
            </label>
            {reviewError && (
              <p className="review-error" role="alert">
                {reviewError}
              </p>
            )}
            <button
              className="primary"
              type="button"
              disabled={!reviewRating || !reviewComment.trim() || reviewSaving}
              onClick={handleSubmitReview}
            >
              Submit review
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast">
          <span>
            <Icon name="check" />
          </span>
          <div>
            <b>Order prepared</b>
            <p>You can now check out safely with Buyer Protection.</p>
          </div>
        </div>
      )}
    </main>
  );
}
