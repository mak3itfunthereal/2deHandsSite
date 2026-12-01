import { useCallback, useEffect, useState } from "react";
import { rawApiClient } from "../api";
import { ApiError } from "../api/client";
import { getStoredSession } from "../api/session";

type PendingIdentityDocument = {
  userId: number;
  username: string;
  email: string;
  uploadedAt: string;
};

type Decision = "verified" | "rejected";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.status === 403) return "Only admins can review ID images.";
    if (error.status === 503) return "ID uploads are disabled on the server.";
    try {
      const body = JSON.parse(error.responseBody) as { message?: unknown };
      if (typeof body.message === "string") return body.message;
    } catch {
      // Fall back to the generic message below.
    }
  }
  return fallback;
}

/** Admin-only list of pending ID uploads with approve / reject buttons (user story 551). */
export default function IdentityReviewPanel() {
  const [pending, setPending] = useState<PendingIdentityDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyUserId, setBusyUserId] = useState<number | null>(null);
  const [imageUrls, setImageUrls] = useState<Record<number, string>>({});

  const loadPending = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await rawApiClient.request<PendingIdentityDocument[]>(
        "accounts/identity-documents/pending",
        { method: "GET" },
      );
      setPending(Array.isArray(result) ? result : []);
    } catch (err) {
      setError(errorMessage(err, "Unable to load pending ID images."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPending();
  }, [loadPending]);

  useEffect(() => () => {
    Object.values(imageUrls).forEach((url) => URL.revokeObjectURL(url));
  }, [imageUrls]);

  const showImage = async (userId: number) => {
    const token = getStoredSession()?.token;
    if (!token) return;
    setError("");
    try {
      const response = await fetch(`${API_BASE_URL}/accounts/${userId}/identity-document`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new ApiError(response.status, await response.text());
      const url = URL.createObjectURL(await response.blob());
      setImageUrls((previous) => ({ ...previous, [userId]: url }));
    } catch (err) {
      setError(errorMessage(err, "Unable to load the ID image."));
    }
  };

  const review = async (document: PendingIdentityDocument, decision: Decision) => {
    setBusyUserId(document.userId);
    setError("");
    setNotice("");
    try {
      await rawApiClient.request<{ status: Decision }>(
        `accounts/${document.userId}/identity-document/review`,
        { method: "POST", body: JSON.stringify({ decision }) },
      );
      setPending((previous) => previous.filter((item) => item.userId !== document.userId));
      setImageUrls((previous) => {
        const { [document.userId]: _removed, ...rest } = previous;
        return rest;
      });
      setNotice(
        decision === "verified"
          ? `${document.username} is now ID verified.`
          : `The ID of ${document.username} was rejected.`,
      );
    } catch (err) {
      setError(errorMessage(err, "Unable to save the review."));
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <section
      className="identity-verification-panel"
      aria-labelledby="identity-review-title"
      style={{ margin: "24px 0" }}
    >
      <div>
        <h3 id="identity-review-title">ID reviews (admin)</h3>
        <p>Check the uploaded ID image and approve or reject it. The image is deleted after review.</p>
      </div>

      {error && <p role="alert" style={{ color: "#dc2626" }}>{error}</p>}
      {notice && <p role="status">{notice}</p>}

      {loading ? (
        <p>Loading pending ID images...</p>
      ) : pending.length === 0 ? (
        <p>There are no ID images waiting for review.</p>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, width: "100%", display: "grid", gap: 16 }}>
          {pending.map((document) => (
            <li
              key={document.userId}
              style={{ borderTop: "1px solid var(--line)", paddingTop: 16, display: "grid", gap: 10 }}
            >
              <div>
                <strong>{document.username}</strong> · {document.email}
                <p>Uploaded {new Date(document.uploadedAt).toLocaleString()}</p>
              </div>

              {imageUrls[document.userId] ? (
                <img
                  src={imageUrls[document.userId]}
                  alt={`ID image of ${document.username}`}
                  style={{ maxWidth: 360, borderRadius: 8, border: "1px solid var(--line)" }}
                />
              ) : (
                <button
                  type="button"
                  className="secondary"
                  style={{ width: "fit-content" }}
                  onClick={() => void showImage(document.userId)}
                >
                  Show ID image
                </button>
              )}

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="primary"
                  disabled={busyUserId === document.userId}
                  onClick={() => void review(document, "verified")}
                >
                  Approve
                </button>
                <button
                  type="button"
                  className="btn-danger"
                  disabled={busyUserId === document.userId}
                  onClick={() => void review(document, "rejected")}
                >
                  Reject
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
