import { useCallback, useEffect, useState } from "react";
import { rawApiClient } from "../api";
import { ApiError } from "../api/client";
import type { ListingReport, ListingReportReason } from "../types";

const REASON_LABELS: Record<ListingReportReason, string> = {
  scam: "Scam or fraud",
  fake: "Fake listing",
  offensive: "Offensive content",
};

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Please log in again to review reports.";
    if (error.status === 403) return "Only admins can review listing reports.";
    try {
      const body = JSON.parse(error.responseBody) as { message?: unknown };
      if (typeof body.message === "string") return body.message;
    } catch {
      // Fall back to the generic message below.
    }
  }
  return fallback;
}

export default function ListingReportsPanel({
  onSelectProduct,
}: {
  onSelectProduct?: (listingId: number) => void;
}) {
  const [reports, setReports] = useState<ListingReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyReportId, setBusyReportId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reviewMessages, setReviewMessages] = useState<Record<number, string>>({});

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      // Fetch the reports that admins can review.
      const result = await rawApiClient.getListingReports();
      if (!Array.isArray(result)) throw new Error("API returned an invalid report list.");
      setReports(result);
      setReviewMessages(Object.fromEntries(
        result.map((report) => [report.id, report.reviewMessage ?? ""]),
      ));
    } catch (err) {
      setError(getErrorMessage(err, "Unable to load listing reports."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const markReviewed = async (reportId: number, reviewMessage: string) => {
    if (!reviewMessage.trim()) {
      setError("Enter a review message before marking this report as reviewed.");
      return;
    }

    // Save the admin's response and reflect the review/email result in the report list.
    setBusyReportId(reportId);
    setError("");
    setNotice("");
    try {
      const result = await rawApiClient.markListingReportReviewed(reportId, reviewMessage);
      setReports((current) =>
        current.map((report) =>
          report.id === reportId
            ? {
                ...report,
                status: "reviewed",
                reviewMessage: reviewMessage.trim(),
                reviewEmailSent: result.notificationSent,
              }
            : report,
        ),
      );
      setNotice(result.notificationSent
        ? `Report #${reportId} marked as reviewed and the message was emailed to the reporter.`
        : `Report #${reportId} was reviewed, but the email was not sent. You can retry it below.`);
    } catch (err) {
      setError(getErrorMessage(err, "Unable to update this report."));
    } finally {
      setBusyReportId(null);
    }
  };

  return (
    <section
      className="identity-verification-panel listing-reports-panel"
      aria-labelledby="listing-reports-title"
      style={{ margin: "24px 0" }}
    >
      <div>
        <h3 id="listing-reports-title">Listing reports (admin)</h3>
        <p>Review reports submitted by users and mark them as reviewed.</p>
      </div>

      {error && <p role="alert" style={{ color: "#dc2626" }}>{error}</p>}
      {notice && <p role="status">{notice}</p>}

      {loading ? (
        <p>Loading listing reports...</p>
      ) : reports.length === 0 ? (
        <p>There are no listing reports.</p>
      ) : (
        <ul className="listing-report-list">
          {reports.map((report) => (
            <li className="listing-report-item" key={report.id}>
              <div>
                <strong>Listing #{report.listingId}</strong>
                <p>{REASON_LABELS[report.reason] ?? report.reason}</p>
                <p>
                  Reported by {report.reporterName || `user #${report.reporterId}`} ·{" "}
                  {new Date(report.createdAt).toLocaleString()}
                </p>
              </div>
              <span className="listing-report-status">{report.status}</span>
              {onSelectProduct && (
                <button
                  type="button"
                  className="secondary"
                  style={{ width: "fit-content" }}
                  onClick={() => onSelectProduct(report.listingId)}
                >
                  View listing
                </button>
              )}
              {report.status === "pending" || !report.reviewEmailSent ? (
                <form
                  className="listing-report-review-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void markReviewed(report.id, reviewMessages[report.id] ?? "");
                  }}
                >
                  <label>
                    Required review message
                    <textarea
                      required
                      minLength={1}
                      maxLength={1000}
                      rows={3}
                      disabled={report.status === "reviewed"}
                      value={reviewMessages[report.id] ?? ""}
                      onChange={(event) =>
                        setReviewMessages((current) => ({
                          ...current,
                          [report.id]: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <button
                    type="submit"
                    className="primary"
                    disabled={busyReportId === report.id}
                  >
                    {busyReportId === report.id
                      ? "Saving..."
                      : report.status === "pending"
                        ? "Mark reviewed and send message"
                        : "Retry email"}
                  </button>
                </form>
              ) : (
                <div>
                  <strong>Message emailed to reporter</strong>
                  <p>{report.reviewMessage}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
