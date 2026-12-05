"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Search,
  Star,
  X,
} from "lucide-react";

type ReviewStatus = "pending" | "approved" | "rejected";
type StatusFilter = "ALL" | "PENDING" | "APPROVED" | "REJECTED";

type ReviewProduct = {
  _id?: string;
  name?: string;
  slug?: string;
  image?: string;
} | null;

type ReviewUser = {
  _id?: string;
  name?: string;
  email?: string;
} | null;

type AdminReview = {
  _id: string;
  productId: ReviewProduct | string;
  user?: ReviewUser | string;
  customerName: string;
  rating: number;
  title: string;
  comment: string;
  images: string[];
  isVerifiedPurchase: boolean;
  status: ReviewStatus;
  createdAt?: string;
  updatedAt?: string;
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

type Summary = {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
};

type ApiResult = {
  success?: boolean;
  message?: string;
  reviews?: AdminReview[];
  review?: AdminReview;
  pagination?: Pagination;
  summary?: Summary;
};

const EMPTY_PAGINATION: Pagination = {
  page: 1,
  limit: 10,
  total: 0,
  totalPages: 0,
};

const EMPTY_SUMMARY: Summary = {
  total: 0,
  pending: 0,
  approved: 0,
  rejected: 0,
};

const FILTERS: StatusFilter[] = [
  "ALL",
  "PENDING",
  "APPROVED",
  "REJECTED",
];

function formatDate(value?: string) {
  if (!value) return "Date unavailable";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

function productName(product: AdminReview["productId"]) {
  if (product && typeof product === "object") {
    return product.name || "Unknown product";
  }

  return "Product";
}

function statusStyle(status: ReviewStatus) {
  switch (status) {
    case "approved":
      return "bg-emerald-50 text-emerald-700 ring-emerald-100";
    case "rejected":
      return "bg-red-50 text-red-700 ring-red-100";
    default:
      return "bg-amber-50 text-amber-700 ring-amber-100";
  }
}

export default function AdminReviewsManager() {
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [summary, setSummary] = useState<Summary>(EMPTY_SUMMARY);
  const [pagination, setPagination] =
    useState<Pagination>(EMPTY_PAGINATION);
  const [status, setStatus] = useState<StatusFilter>("PENDING");
  const [searchDraft, setSearchDraft] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyStatus, setBusyStatus] = useState<ReviewStatus | null>(null);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(pagination.page),
        limit: "10",
        status,
      });

      if (appliedSearch) params.set("search", appliedSearch);

      const response = await fetch(
        `/api/admin/reviews?${params.toString()}`,
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to load reviews.");
      }

      setReviews(Array.isArray(result.reviews) ? result.reviews : []);
      setSummary(result.summary || EMPTY_SUMMARY);

      if (result.pagination) {
  const nextPage =
    result.pagination.totalPages === 0
      ? 1
      : Math.min(
          pagination.page,
          result.pagination.totalPages
        );

  if (nextPage !== pagination.page) {
    setPagination((current) => ({
      ...current,
      page: nextPage,
      ...result.pagination,
    }));
    return;
  }

  setPagination((current) => ({
    ...current,
    ...result.pagination,
  }));
}
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load reviews."
      );
    } finally {
      setLoading(false);
    }
  }, [pagination.page, status, appliedSearch]);

  useEffect(() => {
    let cancelled = false;

    queueMicrotask(() => {
      if (!cancelled) void loadReviews();
    });

    return () => {
      cancelled = true;
    };
  }, [loadReviews]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPagination((current) => ({ ...current, page: 1 }));
    setAppliedSearch(searchDraft.trim());
  }

  function changeFilter(next: StatusFilter) {
    setStatus(next);
    setPagination((current) => ({ ...current, page: 1 }));
    setNotice("");
  }

  async function updateReview(review: AdminReview, nextStatus: ReviewStatus) {
    if (busyId) return;

    setBusyId(review._id);
    setBusyStatus(nextStatus);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/reviews/${encodeURIComponent(review._id)}`,
        {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        }
      );

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to update review.");
      }

      setNotice(result.message || "Review updated successfully.");
      await loadReviews();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update review."
      );
    } finally {
      setBusyId(null);
      setBusyStatus(null);
    }
  }

  async function refresh() {
    setNotice("");
    await loadReviews();
  }

  return (
    <main className="min-h-screen min-w-0 bg-[#f7f8f2] px-3 py-5 sm:px-5 sm:py-7 lg:px-8 lg:py-8">
      <div className="mx-auto max-w-[1450px]">
        <div className="mb-7 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#398878]">
              Workspace / Customer feedback
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#20392e] sm:text-3xl">
              Review Moderation
            </h1>
            <p className="mt-1 text-xs text-[#788478] sm:text-sm">
              Approve customer reviews before they appear on the storefront.
            </p>
          </div>

          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-full border border-[#e1e8dd] bg-white px-4 py-2 text-xs font-semibold text-[#315b45] shadow-sm transition hover:border-[#247744] disabled:opacity-60 sm:self-auto"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>

        <section className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {[
            { label: "All Reviews", value: summary.total, tone: "text-[#20392e]" },
            { label: "Pending", value: summary.pending, tone: "text-amber-600" },
            { label: "Approved", value: summary.approved, tone: "text-emerald-700" },
            { label: "Rejected", value: summary.rejected, tone: "text-red-600" },
          ].map((item) => (
            <article
              key={item.label}
              className="rounded-2xl border border-[#e9ede4] bg-white p-4 shadow-sm sm:p-5"
            >
              <p className="text-[10px] font-semibold text-[#89968a]">
                {item.label}
              </p>
              <p className={`mt-2 text-2xl font-bold ${item.tone}`}>
                {item.value.toLocaleString("en-IN")}
              </p>
            </article>
          ))}
        </section>

        <section className="overflow-hidden rounded-2xl border border-[#e9ede4] bg-white shadow-sm">
          <div className="border-b border-[#edf0e9] p-4 sm:p-5">
            <form
              onSubmit={submitSearch}
              className="flex flex-col gap-3 sm:flex-row"
            >
              <div className="relative min-w-0 flex-1">
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9aa49a]"
                />
                <input
                  value={searchDraft}
                  onChange={(event) => setSearchDraft(event.target.value)}
                  placeholder="Search by customer, product or review text"
                  maxLength={100}
                  className="min-h-11 w-full rounded-xl border border-[#e3e9df] bg-[#fbfcfa] pl-10 pr-4 text-xs text-[#20392e] outline-none transition focus:border-[#398878]"
                />
              </div>
              <button
                type="submit"
                className="min-h-11 rounded-xl bg-[#1d392d] px-5 text-xs font-semibold text-white transition hover:bg-[#294b3b]"
              >
                Search
              </button>
              {(appliedSearch || status !== "PENDING") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchDraft("");
                    setAppliedSearch("");
                    changeFilter("PENDING");
                  }}
                  className="min-h-11 rounded-xl border border-[#e3e9df] px-4 text-xs font-semibold text-[#526356] hover:bg-[#f7f8f2]"
                >
                  Reset
                </button>
              )}
            </form>

            <div className="mt-4 flex flex-wrap gap-2">
              {FILTERS.map((filter) => {
                const active = status === filter;
                const count =
                  filter === "ALL"
                    ? summary.total
                    : summary[filter.toLowerCase() as keyof Summary];

                return (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => changeFilter(filter)}
                    aria-pressed={active}
                    className={`rounded-full px-3.5 py-2 text-[10px] font-bold transition ${
                      active
                        ? "bg-[#1d392d] text-white"
                        : "bg-[#f3f6f0] text-[#607062] hover:bg-[#e8efe4]"
                    }`}
                  >
                    {filter === "ALL" ? "All" : filter.toLowerCase()} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {notice && (
            <div
              role="status"
              className="border-b border-emerald-100 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-700 sm:px-5"
            >
              {notice}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 border-b border-red-100 bg-red-50 px-4 py-3 text-xs text-red-700 sm:px-5"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError("")}
                aria-label="Dismiss error"
              >
                <X size={15} />
              </button>
            </div>
          )}

          {loading ? (
            <div className="flex min-h-56 items-center justify-center gap-2 text-xs text-[#788478]">
              <Loader2 size={17} className="animate-spin" />
              Loading reviews...
            </div>
          ) : reviews.length === 0 ? (
            <div className="px-5 py-16 text-center">
              <MessageSquareText size={32} className="mx-auto text-[#b8c5b5]" />
              <h2 className="mt-4 text-sm font-semibold text-[#405344]">
                No reviews found
              </h2>
              <p className="mt-1 text-xs text-[#89968a]">
                {status === "PENDING"
                  ? "There are no reviews waiting for approval."
                  : "Try another status filter or search term."}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#edf0e9]">
              {reviews.map((review) => {
                const busy = busyId === review._id;
                

                return (
                  <article key={review._id} className="p-4 sm:p-5">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-1 text-[9px] font-bold uppercase tracking-wide ring-1 ring-inset ${statusStyle(review.status)}`}
                          >
                            {review.status}
                          </span>
                          {review.isVerifiedPurchase && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[9px] font-bold text-blue-700">
                              <Check size={11} />
                              Verified purchase
                            </span>
                          )}
                          <span className="text-[10px] text-[#9aa49a]">
                            {formatDate(review.createdAt)}
                          </span>
                        </div>

                        <h2 className="mt-3 text-sm font-bold text-[#20392e]">
                          {review.title}
                        </h2>
                        <p className="mt-1 text-[10px] font-medium text-[#718071]">
                          {productName(review.productId)} · {review.customerName}
                        </p>

                        <div
                          className="mt-2 flex items-center gap-1 text-amber-500"
                          aria-label={`${review.rating} out of 5 stars`}
                        >
                          {Array.from({ length: 5 }).map((_, index) => (
                            <Star
                              key={index}
                              size={13}
                              fill={
                                index < review.rating ? "currentColor" : "none"
                              }
                            />
                          ))}
                          <span className="ml-1 text-[10px] font-semibold text-[#657466]">
                            {review.rating}/5
                          </span>
                        </div>

                        <p className="mt-3 whitespace-pre-line text-xs leading-6 text-[#59675b]">
                          {review.comment}
                        </p>

                        {review.images?.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {review.images.map((image, index) => (
                              <a
                                key={`${image}-${index}`}
                                href={image}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#e3e9df] px-2.5 py-2 text-[10px] font-semibold text-[#42604a] hover:bg-[#f7f8f2]"
                              >
                                <ImageIcon size={13} />
                                Photo {index + 1}
                              </a>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-row gap-2 lg:w-36 lg:flex-col">
                        <button
                          type="button"
                          onClick={() => updateReview(review, "approved")}
                          disabled={busy || review.status === "approved"}
                          className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#1d392d] px-3 text-[10px] font-semibold text-white transition hover:bg-[#294b3b] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {busy && busyStatus === "approved" ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Check size={13} />
                          )}
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => updateReview(review, "rejected")}
                          disabled={busy || review.status === "rejected"}
                          className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-red-200 px-3 text-[10px] font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {busy && busyStatus === "rejected" ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <X size={13} />
                          )}
                          Reject
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <div className="flex flex-col gap-3 border-t border-[#edf0e9] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-[10px] text-[#89968a]">
              {pagination.total === 0
                ? "No reviews to display"
                : `Showing ${(pagination.page - 1) * pagination.limit + 1}–${Math.min(
                    pagination.page * pagination.limit,
                    pagination.total
                  )} of ${pagination.total} reviews`}
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setPagination((current) => ({
                    ...current,
                    page: Math.max(1, current.page - 1),
                  }))
                }
                disabled={pagination.page <= 1 || loading}
                aria-label="Previous page"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#e3e9df] text-[#526356] hover:bg-[#f7f8f2] disabled:opacity-40"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="min-w-20 text-center text-[10px] font-semibold text-[#657466]">
                Page {pagination.page} of {Math.max(1, pagination.totalPages)}
              </span>
              <button
                type="button"
                onClick={() =>
                  setPagination((current) => ({
                    ...current,
                    page: Math.min(
                      Math.max(1, pagination.totalPages),
                      current.page + 1
                    ),
                  }))
                }
                disabled={
                  pagination.page >= pagination.totalPages || loading
                }
                aria-label="Next page"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#e3e9df] text-[#526356] hover:bg-[#f7f8f2] disabled:opacity-40"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
