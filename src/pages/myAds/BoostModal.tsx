import { useEffect, useRef, useState } from "react";
import type { Product } from "../../types";
import { Icon } from "../../components/ui";
import { BOOST_OPTIONS, boostUntil } from "../../utils/boost";
import { formatPrice } from "../../utils/sellForm";

/**
 * Modal to buy a Top boost for one ad (task 508).
 * The seller picks 3 or 7 days and confirms. Payment is a mock for now.
 * Closes with Escape, the X button, Cancel, or a click outside.
 */
export function BoostModal({
  product,
  onBoost,
  onClose,
}: {
  product: Product;
  onBoost: (updated: Product) => Promise<void>;
  onClose: () => void;
}) {
  const [days, setDays] = useState(BOOST_OPTIONS[0].days);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const firstOptionRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    firstOptionRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const chosen = BOOST_OPTIONS.find((o) => o.days === days) ?? BOOST_OPTIONS[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onBoost({ ...product, top: true, topUntil: boostUntil(chosen.days) });
      onClose();
    } catch {
      setError("The boost could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal boost-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="boost-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button className="modal-close" onClick={onClose} type="button" aria-label="Close">
          <Icon name="close" />
        </button>
        <span className="eyebrow">Promote to Top</span>
        <h2 id="boost-title">{product.title}</h2>
        <p>Your ad gets a "Top" badge and is shown first in search results.</p>

        <form onSubmit={handleSubmit}>
          <fieldset className="boost-options">
            <legend>Choose a boost</legend>
            {BOOST_OPTIONS.map((option, i) => (
              <label key={option.days} className={days === option.days ? "selected" : ""}>
                <input
                  ref={i === 0 ? firstOptionRef : undefined}
                  type="radio"
                  name="boost"
                  value={option.days}
                  checked={days === option.days}
                  onChange={() => setDays(option.days)}
                />
                <span>{option.days} days on top</span>
                <strong>{formatPrice(option.price)}</strong>
              </label>
            ))}
          </fieldset>

          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}

          <div className="modal-actions">
            <button className="secondary" type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" type="submit" disabled={saving}>
              {saving ? "Processing…" : `Pay ${formatPrice(chosen.price)}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
