
"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  PackageCheck,
  RefreshCw,
  Truck,
  X,
} from "lucide-react";

type PickupRequestStatus =
  | "NOT_REQUESTED"
  | "REQUESTING"
  | "REQUESTED"
  | "FAILED"
  | "UNKNOWN";

type ManifestStatus =
  | "NOT_GENERATED"
  | "GENERATING"
  | "GENERATED"
  | "FAILED"
  | "UNKNOWN";

type Props = {
  orderId: string;
  awbCode: string;
  courierName: string;
  pickupRequestStatus?: PickupRequestStatus;
  pickupReference?: string;
  pickupRequestedAt?: string | null;
  pickupScheduledAt?: string | null;
  pickupRequestError?: string;
  manifestStatus?: ManifestStatus;
  manifestUrl?: string;
  manifestGeneratedAt?: string | null;
  manifestError?: string;
  onClose: () => void;
  onUpdated?: () => Promise<void> | void;
};

type ApiResult = {
  success?: boolean;
  message?: string;
  pickupRequestStatus?: PickupRequestStatus;
  pickupReference?: string;
  pickupScheduledAt?: string | null;
  manifestStatus?: ManifestStatus;
  manifestUrl?: string;
  manifestGeneratedAt?: string | null;
};

function orderNumber(id: string) {
  return id.slice(-8).toUpperCase();
}

function formatDate(value?: string | null) {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

export default function AdminShiprocketFulfillmentPanel({
  orderId,
  awbCode,
  courierName,
  pickupRequestStatus: initialPickupStatus,
  pickupReference: initialPickupReference,
  pickupRequestedAt: initialPickupRequestedAt,
  pickupScheduledAt: initialPickupScheduledAt,
  pickupRequestError: initialPickupError,
  manifestStatus: initialManifestStatus,
  manifestUrl: initialManifestUrl,
  manifestGeneratedAt: initialManifestGeneratedAt,
  manifestError: initialManifestError,
  onClose,
  onUpdated,
}: Props) {
  const [pickupStatus, setPickupStatus] =
    useState<PickupRequestStatus>(
      initialPickupStatus || "NOT_REQUESTED"
    );

  const [pickupReference, setPickupReference] =
    useState(initialPickupReference || "");

  const [pickupRequestedAt, setPickupRequestedAt] =
    useState(initialPickupRequestedAt || null);

  const [pickupScheduledAt, setPickupScheduledAt] =
    useState(initialPickupScheduledAt || null);

  const [pickupError, setPickupError] =
    useState(initialPickupError || "");

  const [manifestStatus, setManifestStatus] =
    useState<ManifestStatus>(
      initialManifestStatus || "NOT_GENERATED"
    );

  const [manifestUrl, setManifestUrl] =
    useState(initialManifestUrl || "");

  const [manifestGeneratedAt, setManifestGeneratedAt] =
    useState(initialManifestGeneratedAt || null);

  const [manifestError, setManifestError] =
    useState(initialManifestError || "");

  const [pickupBusy, setPickupBusy] = useState(false);
  const [manifestBusy, setManifestBusy] = useState(false);

  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  // --------------------------------
  // Request or retry pickup
  // --------------------------------

  async function requestPickup() {
    if (pickupBusy) return;

    if (
      pickupStatus === "REQUESTING" ||
      pickupStatus === "REQUESTED" ||
      pickupStatus === "UNKNOWN"
    ) {
      return;
    }

    const retry = pickupStatus === "FAILED";

    const confirmationMessage = retry
      ? "Shiprocket previously reported a failed pickup request. Retry the pickup request?"
      : `Request courier pickup for AWB ${awbCode}? This will send a real pickup request to Shiprocket.`;

    if (!window.confirm(confirmationMessage)) {
      return;
    }

    setPickupBusy(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/shipping/shipments/${encodeURIComponent(
          orderId
        )}/shiprocket/pickup`,
        {
          method: "POST",
          credentials: "include",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(
            retry ? { retry: true } : {}
          ),
        }
      );

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success) {
        // Keep the panel synchronized with the
        // status returned by the backend.
        if (result.pickupRequestStatus) {
          setPickupStatus(result.pickupRequestStatus);

          if (
            result.pickupRequestStatus === "FAILED" ||
            result.pickupRequestStatus === "UNKNOWN"
          ) {
            setPickupError(result.message || "");
          }

          await onUpdated?.();
        }

        throw new Error(
          result.message || "Unable to request courier pickup."
        );
      }

      setPickupStatus("REQUESTED");
      setPickupReference(result.pickupReference || "");
      setPickupRequestedAt(new Date().toISOString());
      setPickupScheduledAt(result.pickupScheduledAt || null);
      setPickupError("");

      setManifestStatus("NOT_GENERATED");
      setManifestError("");

      setNotice(
        result.message ||
          "Courier pickup was confirmed by Shiprocket."
      );

      await onUpdated?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to request courier pickup."
      );
    } finally {
      setPickupBusy(false);
    }
  }

  // --------------------------------
  // Generate or retry manifest
  // --------------------------------

  async function generateManifest() {
    if (manifestBusy || pickupStatus !== "REQUESTED") {
      return;
    }

    if (manifestStatus === "GENERATED" && manifestUrl) {
      return;
    }

    if (
      manifestStatus === "GENERATING" ||
      manifestStatus === "UNKNOWN"
    ) {
      return;
    }

    const retry = manifestStatus === "FAILED";

    setManifestBusy(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/shipping/shipments/${encodeURIComponent(
          orderId
        )}/shiprocket/manifest`,
        {
          method: "POST",
          credentials: "include",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(
            retry ? { retry: true } : {}
          ),
        }
      );

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success) {
        // Keep the panel synchronized with the
        // status returned by the backend.
        if (result.manifestStatus) {
          setManifestStatus(result.manifestStatus);

          if (
            result.manifestStatus === "FAILED" ||
            result.manifestStatus === "UNKNOWN"
          ) {
            setManifestError(result.message || "");
          }

          await onUpdated?.();
        }

        throw new Error(
          result.message || "Unable to generate manifest."
        );
      }

      if (!result.manifestUrl) {
        throw new Error(
          "Shiprocket did not return a manifest URL. Check the Shiprocket dashboard before retrying."
        );
      }

      setManifestStatus("GENERATED");
      setManifestUrl(result.manifestUrl);
      setManifestGeneratedAt(
        result.manifestGeneratedAt || new Date().toISOString()
      );
      setManifestError("");

      setNotice(
        result.message ||
          "Manifest generated successfully."
      );

      await onUpdated?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to generate manifest."
      );
    } finally {
      setManifestBusy(false);
    }
  }

  const pickupConfirmed = pickupStatus === "REQUESTED";

  const manifestGenerated =
    manifestStatus === "GENERATED" &&
    Boolean(manifestUrl);

  const pickupBlocked =
    pickupStatus === "REQUESTING" ||
    pickupStatus === "UNKNOWN" ||
    pickupStatus === "REQUESTED";

  const manifestBlocked =
    manifestStatus === "GENERATING" ||
    manifestStatus === "UNKNOWN" ||
    manifestGenerated;

  return (
    <div className="fixed inset-0 z-[140] flex items-end justify-center bg-[#173b2b]/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Close fulfillment panel"
        onClick={onClose}
        className="absolute inset-0"
      />

      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="fulfillment-title"
        className="relative z-10 max-h-[94dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-[#f9fbf7] shadow-2xl sm:rounded-2xl"
      >
        {/* Header */}
        <header className="flex items-center justify-between border-b border-[#e6ece2] bg-white px-5 py-4">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#398878]">
              Shiprocket fulfillment
            </p>

            <h2
              id="fulfillment-title"
              className="mt-1 text-base font-bold text-[#20392e]"
            >
              Pickup and manifest
            </h2>

            <p className="mt-1 text-[10px] text-[#89968a]">
              Order #{orderNumber(orderId)}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#e3e9df] bg-white text-[#536557] hover:bg-[#f1f5ef]"
          >
            <X size={17} />
          </button>
        </header>

        <div className="space-y-4 p-5">
          {/* Notices */}
          {notice && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-3 text-[10px] leading-5 text-emerald-800">
              <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
              <p>{notice}</p>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 px-3 py-3 text-[10px] leading-5 text-red-700">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <p>{error}</p>
            </div>
          )}

          {/* AWB details */}
          <section className="rounded-xl border border-[#e7ece3] bg-white p-4">
            <div className="flex items-center gap-2">
              <Truck size={15} className="text-[#398878]" />

              <h3 className="text-xs font-bold text-[#20392e]">
                Assigned courier
              </h3>
            </div>

            <p className="mt-3 text-xs font-semibold text-[#315b45]">
              {courierName}
            </p>

            <p className="mt-1 break-all text-[11px] font-bold text-[#536557]">
              AWB: {awbCode}
            </p>
          </section>

          {/* Pickup step */}
          <section className="rounded-xl border border-[#e7ece3] bg-white p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <PackageCheck size={16} className="text-[#398878]" />

                <h3 className="text-xs font-bold text-[#20392e]">
                  1. Courier pickup
                </h3>
              </div>

              <span
                className={`rounded-full px-2.5 py-1 text-[9px] font-bold ${
                  pickupConfirmed
                    ? "bg-emerald-50 text-emerald-700"
                    : pickupStatus === "FAILED" ||
                        pickupStatus === "UNKNOWN"
                      ? "bg-red-50 text-red-700"
                      : "bg-amber-50 text-amber-700"
                }`}
              >
                {pickupStatus.replaceAll("_", " ")}
              </span>
            </div>

            {pickupConfirmed ? (
              <div className="mt-4 space-y-3">
                <div>
                  <p className="text-[9px] uppercase tracking-wide text-[#89968a]">
                    Pickup reference
                  </p>

                  <p className="mt-1 break-words text-xs font-semibold text-[#315b45]">
                    {pickupReference || "Reference not returned"}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <p className="text-[9px] uppercase tracking-wide text-[#89968a]">
                      Pickup scheduled date
                    </p>

                    <p className="mt-1 text-[10px] font-semibold text-[#536557]">
                      {formatDate(pickupScheduledAt)}
                    </p>
                  </div>

                  <div>
                    <p className="text-[9px] uppercase tracking-wide text-[#89968a]">
                      Request confirmed
                    </p>

                    <p className="mt-1 text-[10px] font-semibold text-[#536557]">
                      {formatDate(pickupRequestedAt)}
                    </p>
                  </div>
                </div>

                <p className="rounded-lg bg-emerald-50 p-3 text-[10px] leading-5 text-emerald-800">
                  Shiprocket has confirmed the pickup request. This does not
                  mean the courier has already collected the parcel.
                </p>
              </div>
            ) : (
              <div className="mt-3">
                {pickupError && (
                  <p className="mb-3 rounded-lg bg-red-50 p-3 text-[10px] leading-5 text-red-700">
                    {pickupError}
                  </p>
                )}

                {pickupStatus === "UNKNOWN" ||
                pickupStatus === "REQUESTING" ? (
                  <p className="rounded-lg bg-amber-50 p-3 text-[10px] leading-5 text-amber-800">
                    The request may have reached Shiprocket, but its result
                    could not be confirmed. Check your Shiprocket dashboard
                    before taking another action. Automatic retry is disabled
                    to prevent duplicate pickup requests.
                  </p>
                ) : (
                  <>
                    <p className="text-[10px] leading-5 text-[#788478]">
                      {pickupStatus === "FAILED"
                        ? "Shiprocket reported a failed pickup request. You can retry after checking the failure in your Shiprocket account."
                        : "Request the courier to collect the packed parcel from the registered pickup location."}
                    </p>

                    <button
                      type="button"
                      onClick={() => void requestPickup()}
                      disabled={pickupBusy || pickupBlocked}
                      className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#247744] px-4 text-xs font-bold text-white transition hover:bg-[#1d6037] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {pickupBusy ? (
                        <Loader2
                          size={14}
                          className="animate-spin"
                        />
                      ) : pickupStatus === "FAILED" ? (
                        <RefreshCw size={14} />
                      ) : (
                        <Truck size={14} />
                      )}

                      {pickupBusy
                        ? "Requesting pickup..."
                        : pickupStatus === "FAILED"
                          ? "Retry pickup request"
                          : "Request courier pickup"}
                    </button>
                  </>
                )}
              </div>
            )}
          </section>

          {/* Manifest step */}
          <section
            className={`rounded-xl border p-4 ${
              pickupConfirmed
                ? "border-[#e7ece3] bg-white"
                : "border-[#edf0e9] bg-[#fafcf9]"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileText size={16} className="text-[#398878]" />

                <h3 className="text-xs font-bold text-[#20392e]">
                  2. Shipment manifest
                </h3>
              </div>

              <span
                className={`rounded-full px-2.5 py-1 text-[9px] font-bold ${
                  manifestGenerated
                    ? "bg-emerald-50 text-emerald-700"
                    : manifestStatus === "FAILED" ||
                        manifestStatus === "UNKNOWN"
                      ? "bg-red-50 text-red-700"
                      : "bg-gray-100 text-gray-600"
                }`}
              >
                {manifestStatus.replaceAll("_", " ")}
              </span>
            </div>

            {!pickupConfirmed ? (
              <p className="mt-3 text-[10px] leading-5 text-[#89968a]">
                Manifest generation becomes available after Shiprocket
                confirms the pickup request.
              </p>
            ) : manifestGenerated ? (
              <div className="mt-3 space-y-3">
                <div>
                  <p className="text-[9px] uppercase tracking-wide text-[#89968a]">
                    Generated on
                  </p>

                  <p className="mt-1 text-[10px] font-semibold text-[#536557]">
                    {formatDate(manifestGeneratedAt)}
                  </p>
                </div>

                <a
                  href={manifestUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
                >
                  <FileText size={14} />
                  Open / Download manifest
                  <ExternalLink size={13} />
                </a>
              </div>
            ) : (
              <div className="mt-3">
                {manifestError && (
                  <p className="mb-3 rounded-lg bg-red-50 p-3 text-[10px] leading-5 text-red-700">
                    {manifestError}
                  </p>
                )}

                {manifestStatus === "UNKNOWN" ||
                manifestStatus === "GENERATING" ? (
                  <p className="rounded-lg bg-amber-50 p-3 text-[10px] leading-5 text-amber-800">
                    The manifest request result is uncertain. Check the
                    Shiprocket dashboard before trying again.
                  </p>
                ) : (
                  <>
                    <p className="text-[10px] leading-5 text-[#788478]">
                      Generate the manifest after the pickup request has
                      been confirmed by Shiprocket.
                    </p>

                    <button
                      type="button"
                      onClick={() => void generateManifest()}
                      disabled={
                        manifestBusy ||
                        manifestBlocked ||
                        !pickupConfirmed
                      }
                      className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#247744] px-4 text-xs font-bold text-white transition hover:bg-[#1d6037] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {manifestBusy ? (
                        <Loader2
                          size={14}
                          className="animate-spin"
                        />
                      ) : manifestStatus === "FAILED" ? (
                        <RefreshCw size={14} />
                      ) : (
                        <FileText size={14} />
                      )}

                      {manifestBusy
                        ? "Generating manifest..."
                        : manifestStatus === "FAILED"
                          ? "Retry manifest generation"
                          : "Generate manifest"}
                    </button>
                  </>
                )}
              </div>
            )}
          </section>

          <div className="flex justify-end border-t border-[#e6ece2] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 rounded-xl border border-[#dfe8dc] bg-white px-5 text-xs font-bold text-[#536557] hover:bg-[#f1f5ef]"
            >
              Close
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
