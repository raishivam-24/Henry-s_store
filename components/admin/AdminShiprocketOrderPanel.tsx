
"use client";

import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";

import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Truck,
  X,
} from "lucide-react";

type PickupLocation = {
  id: number;
  name: string;
  city: string;
  state: string;
  pincode: string;
  isPrimary: boolean;
};

type CourierOption = {
  courierId: number;
  courierName: string;
  rate: number | null;
  rating: number | null;
  estimatedDeliveryDays: number | null;
  estimatedDeliveryDate: string | null;
  pickupAvailability: string | null;
  realtimeTracking: string | null;
  codAvailable: boolean;
};

type ApiResult = {
  success?: boolean;
  message?: string;
  pickupLocations?: PickupLocation[];
  couriers?: CourierOption[];
  shiprocketOrderId?: string;
  shipmentId?: string;
  recommendedCourierId?: number | null;
  awbCode?: string;
  courierName?: string;
};

type PackageDetails = {
  weight?: number;
  length?: number;
  breadth?: number;
  height?: number;
};

type Props = {
  orderId: string;
  existingShiprocketOrderId?: string;
  existingShipmentId?: string;
  existingPackageDetails?: PackageDetails;
  onClose: () => void;
  onOrderCreated?: () => Promise<void> | void;
};

function currency(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

export default function AdminShiprocketOrderPanel({
  orderId,
  existingShiprocketOrderId,
  existingShipmentId,
  existingPackageDetails,
  onClose,
  onOrderCreated,
}: Props) {
  const [pickupLocations, setPickupLocations] =
    useState<PickupLocation[]>([]);

  const [pickupLocation, setPickupLocation] = useState("");
  const [pickupLoading, setPickupLoading] = useState(false);

  const [weight, setWeight] = useState(
    existingPackageDetails?.weight?.toString() || ""
  );

  const [length, setLength] = useState(
    existingPackageDetails?.length?.toString() || ""
  );

  const [breadth, setBreadth] = useState(
    existingPackageDetails?.breadth?.toString() || ""
  );

  const [height, setHeight] = useState(
    existingPackageDetails?.height?.toString() || ""
  );

  const [shiprocketOrderId, setShiprocketOrderId] =
    useState(existingShiprocketOrderId || "");

  const [shipmentId, setShipmentId] =
    useState(existingShipmentId || "");

  const [couriers, setCouriers] = useState<CourierOption[]>([]);

  const [recommendedCourierId, setRecommendedCourierId] =
    useState<number | null>(null);

  const [selectedCourierId, setSelectedCourierId] =
    useState<number | null>(null);

  const [courierLoading, setCourierLoading] = useState(false);
  const [awbLoading, setAwbLoading] = useState(false);
  const [assigning, setAssigning] = useState(false);

  const [awbCode, setAwbCode] = useState("");
  const [assignedCourierName, setAssignedCourierName] =
    useState("");

  const [stage, setStage] = useState<"FORM" | "COURIERS">(
    existingShiprocketOrderId ? "COURIERS" : "FORM"
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // --------------------------------
  // Load pickup locations
  // --------------------------------

  const loadPickupLocations = useCallback(async () => {
    setPickupLoading(true);
    setError("");

    try {
      const response = await fetch(
        "/api/admin/shipping/pickup-locations",
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message ||
            "Unable to load Shiprocket pickup locations."
        );
      }

      const locations = Array.isArray(result.pickupLocations)
        ? result.pickupLocations
        : [];

      setPickupLocations(locations);

      const primary = locations.find(
        (location) => location.isPrimary
      );

      setPickupLocation(
        (primary || locations[0])?.name || ""
      );

      if (locations.length === 0) {
        setError(
          "No pickup locations are configured in this Shiprocket account. Add a pickup location in Shiprocket first."
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load pickup locations."
      );
    } finally {
      setPickupLoading(false);
    }
  }, []);

  // --------------------------------
  // Load courier options
  // --------------------------------

  const loadCourierOptions = useCallback(async () => {
    if (!orderId) return;

    setCourierLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/admin/shipping/shipments/${encodeURIComponent(
          orderId
        )}/shiprocket`,
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message ||
            "Unable to retrieve available couriers."
        );
      }

      const available = Array.isArray(result.couriers)
        ? result.couriers
        : [];

      setCouriers(available);

      const recommended =
        typeof result.recommendedCourierId === "number"
          ? result.recommendedCourierId
          : null;

      setRecommendedCourierId(recommended);

      setSelectedCourierId((current) => {
        if (
          current !== null &&
          available.some((courier) => courier.courierId === current)
        ) {
          return current;
        }

        if (
          recommended !== null &&
          available.some(
            (courier) => courier.courierId === recommended
          )
        ) {
          return recommended;
        }

        return available[0]?.courierId ?? null;
      });

      if (available.length === 0) {
        setError(
          "No courier options were returned for this route. Check the pickup and delivery PIN codes."
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to retrieve available couriers."
      );
    } finally {
      setCourierLoading(false);
    }
  }, [orderId]);

  // --------------------------------
  // Load existing AWB
  // --------------------------------

  const loadAwbDetails = useCallback(async () => {
    if (!orderId) return;

    setAwbLoading(true);

    try {
      const response = await fetch(
        `/api/admin/shipping/shipments/${encodeURIComponent(
          orderId
        )}/shiprocket/awb`,
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Unable to load AWB details."
        );
      }

      setAwbCode(result.awbCode || "");
      setAssignedCourierName(result.courierName || "");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load AWB details."
      );
    } finally {
      setAwbLoading(false);
    }
  }, [orderId]);

  // --------------------------------
  // Initial loading
  // --------------------------------

  useEffect(() => {
    let cancelled = false;

    queueMicrotask(() => {
      if (cancelled) return;

      if (existingShiprocketOrderId) {
        void loadCourierOptions();
        void loadAwbDetails();
      } else {
        void loadPickupLocations();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    existingShiprocketOrderId,
    loadCourierOptions,
    loadAwbDetails,
    loadPickupLocations,
  ]);

  // --------------------------------
  // Create Shiprocket order
  // --------------------------------

  async function createShiprocketOrder(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (
      submitting ||
      !pickupLocation ||
      !weight ||
      !length ||
      !breadth ||
      !height
    ) {
      return;
    }

    setSubmitting(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/shipping/shipments/${encodeURIComponent(
          orderId
        )}/shiprocket`,
        {
          method: "POST",
          credentials: "include",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            pickupLocation,
            weight: Number(weight),
            length: Number(length),
            breadth: Number(breadth),
            height: Number(height),
          }),
        }
      );

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message ||
            "Unable to create the Shiprocket order."
        );
      }

      if (
        !result.shiprocketOrderId ||
        !result.shipmentId
      ) {
        throw new Error(
          "Shiprocket did not return the required order and shipment IDs. Check its dashboard before retrying."
        );
      }

      setShiprocketOrderId(result.shiprocketOrderId);
      setShipmentId(result.shipmentId);
      setStage("COURIERS");

      setNotice(
        result.message ||
          "Shiprocket order created. Loading courier options."
      );

      await onOrderCreated?.();

      await Promise.all([
        loadCourierOptions(),
        loadAwbDetails(),
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create the Shiprocket order."
      );
    } finally {
      setSubmitting(false);
    }
  }

  // --------------------------------
  // Assign selected courier and AWB
  // --------------------------------

  async function assignCourier() {
    if (
      assigning ||
      !selectedCourierId ||
      awbCode
    ) {
      return;
    }

    const selectedCourier = couriers.find(
      (courier) => courier.courierId === selectedCourierId
    );

    if (!selectedCourier) {
      setError("Select an available courier first.");
      return;
    }

    const confirmed = window.confirm(
      `Assign ${selectedCourier.courierName} to this shipment and generate its AWB? This is a real Shiprocket action. It will not request pickup.`
    );

    if (!confirmed) return;

    setAssigning(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/shipping/shipments/${encodeURIComponent(
          orderId
        )}/shiprocket/awb`,
        {
          method: "POST",
          credentials: "include",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            courierId: selectedCourierId,
          }),
        }
      );

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Unable to assign an AWB."
        );
      }

      if (!result.awbCode) {
        throw new Error(
          "The server did not return an AWB. Check Shiprocket before retrying."
        );
      }

      setAwbCode(result.awbCode);
      setAssignedCourierName(
        result.courierName || selectedCourier.courierName
      );

      setNotice(
        result.message ||
          "AWB assigned successfully. Pickup is not yet booked."
      );

      await onOrderCreated?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to assign an AWB."
      );
    } finally {
      setAssigning(false);
    }
  }

  // --------------------------------
  // Main interface
  // --------------------------------

  return (
    <div className="fixed inset-0 z-[130] flex items-end justify-center bg-[#173b2b]/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Close Shiprocket panel"
        onClick={onClose}
        className="absolute inset-0"
      />

      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="shiprocket-panel-title"
        className="relative z-10 max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-[#f9fbf7] shadow-2xl sm:rounded-2xl"
      >
        {/* Header */}
        <header className="flex items-center justify-between border-b border-[#e6ece2] bg-white px-5 py-4">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#398878]">
              Shiprocket integration
            </p>

            <h2
              id="shiprocket-panel-title"
              className="mt-1 text-base font-bold text-[#20392e]"
            >
              {stage === "FORM"
                ? "Create Shiprocket order"
                : "Courier selection and AWB"}
            </h2>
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
          {/* Success notice */}
          {notice && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-3 text-[10px] leading-5 text-emerald-800">
              <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
              <p>{notice}</p>
            </div>
          )}

          {/* Error notice */}
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 px-3 py-3 text-[10px] leading-5 text-red-700">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <p>{error}</p>
            </div>
          )}

          {/* Step 1: Package details and order creation */}
          {stage === "FORM" ? (
            <form
              onSubmit={createShiprocketOrder}
              className="space-y-4"
            >
              <div className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-3 text-[10px] leading-5 text-blue-800">
                Enter the actual weight and dimensions of the fully packed
                parcel. This creates an order in Shiprocket. It does not
                assign an AWB or book a pickup.
              </div>

              {pickupLoading ? (
                <div className="flex items-center gap-2 rounded-xl bg-white p-4 text-xs text-[#647568]">
                  <Loader2 size={15} className="animate-spin" />
                  Loading pickup locations...
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="shiprocket-pickup-location"
                    className="mb-1.5 block text-[10px] font-bold text-[#536557]"
                  >
                    Pickup location
                  </label>

                  <select
                    id="shiprocket-pickup-location"
                    required
                    value={pickupLocation}
                    onChange={(event) =>
                      setPickupLocation(event.target.value)
                    }
                    disabled={pickupLocations.length === 0}
                    className="h-11 w-full rounded-xl border border-[#e2e9df] bg-white px-3 text-xs text-[#20392e] outline-none focus:border-[#398878] disabled:opacity-50"
                  >
                    <option value="">Select pickup location</option>

                    {pickupLocations.map((location) => (
                      <option
                        key={location.id}
                        value={location.name}
                      >
                        {location.name} — {location.city},{" "}
                        {location.state} ({location.pincode})
                        {location.isPrimary ? " · Primary" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="shiprocket-weight"
                    className="mb-1.5 block text-[10px] font-bold text-[#536557]"
                  >
                    Packed weight (kg)
                  </label>

                  <input
                    id="shiprocket-weight"
                    required
                    type="number"
                    min="0.001"
                    max="500"
                    step="0.001"
                    value={weight}
                    onChange={(event) =>
                      setWeight(event.target.value)
                    }
                    placeholder="e.g. 0.75"
                    className="h-11 w-full rounded-xl border border-[#e2e9df] bg-white px-3 text-xs text-[#20392e] outline-none focus:border-[#398878]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="shiprocket-length"
                    className="mb-1.5 block text-[10px] font-bold text-[#536557]"
                  >
                    Length (cm)
                  </label>

                  <input
                    id="shiprocket-length"
                    required
                    type="number"
                    min="0.51"
                    max="1000"
                    step="0.1"
                    value={length}
                    onChange={(event) =>
                      setLength(event.target.value)
                    }
                    placeholder="e.g. 20"
                    className="h-11 w-full rounded-xl border border-[#e2e9df] bg-white px-3 text-xs text-[#20392e] outline-none focus:border-[#398878]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="shiprocket-breadth"
                    className="mb-1.5 block text-[10px] font-bold text-[#536557]"
                  >
                    Breadth (cm)
                  </label>

                  <input
                    id="shiprocket-breadth"
                    required
                    type="number"
                    min="0.51"
                    max="1000"
                    step="0.1"
                    value={breadth}
                    onChange={(event) =>
                      setBreadth(event.target.value)
                    }
                    placeholder="e.g. 15"
                    className="h-11 w-full rounded-xl border border-[#e2e9df] bg-white px-3 text-xs text-[#20392e] outline-none focus:border-[#398878]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="shiprocket-height"
                    className="mb-1.5 block text-[10px] font-bold text-[#536557]"
                  >
                    Height (cm)
                  </label>

                  <input
                    id="shiprocket-height"
                    required
                    type="number"
                    min="0.51"
                    max="1000"
                    step="0.1"
                    value={height}
                    onChange={(event) =>
                      setHeight(event.target.value)
                    }
                    placeholder="e.g. 10"
                    className="h-11 w-full rounded-xl border border-[#e2e9df] bg-white px-3 text-xs text-[#20392e] outline-none focus:border-[#398878]"
                  />
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-[#e6ece2] pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="min-h-10 rounded-xl border border-[#dfe8dc] bg-white px-4 text-xs font-bold text-[#536557] hover:bg-[#f1f5ef] disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    pickupLoading ||
                    !pickupLocation ||
                    !weight ||
                    !length ||
                    !breadth ||
                    !height ||
                    Number(weight) <= 0 ||
                    Number(length) <= 0.5 ||
                    Number(breadth) <= 0.5 ||
                    Number(height) <= 0.5
                  }
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#247744] px-5 text-xs font-bold text-white hover:bg-[#1d6037] disabled:opacity-50"
                >
                  {submitting && (
                    <Loader2 size={14} className="animate-spin" />
                  )}

                  {submitting
                    ? "Creating..."
                    : "Create Shiprocket order"}
                </button>
              </div>
            </form>
          ) : (
            /* Step 2: Courier options and AWB */
            <div className="space-y-4">
              <div className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-3 text-[10px] leading-5 text-blue-800">
                <strong>Shiprocket order ID:</strong>{" "}
                {shiprocketOrderId || "—"}
                <br />

                <strong>Shipment ID:</strong> {shipmentId || "—"}
                <br />

                Select a courier and explicitly assign its AWB. Pickup will
                remain unbooked until the next step.
              </div>

              {/* AWB already assigned */}
              {awbLoading ? (
                <div className="flex items-center gap-2 rounded-xl bg-white p-3 text-xs text-[#647568]">
                  <Loader2 size={15} className="animate-spin" />
                  Checking existing AWB...
                </div>
              ) : awbCode ? (
                <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                  <div className="flex items-center gap-2 text-emerald-800">
                    <CheckCircle2 size={16} />
                    <p className="text-xs font-bold">
                      AWB assigned successfully
                    </p>
                  </div>

                  <p className="mt-3 text-[10px] text-emerald-800">
                    Courier
                  </p>

                  <p className="text-sm font-bold text-emerald-950">
                    {assignedCourierName || "Courier"}
                  </p>

                  <p className="mt-3 text-[10px] text-emerald-800">
                    AWB number
                  </p>

                  <p className="break-all text-sm font-bold tracking-wide text-emerald-950">
                    {awbCode}
                  </p>

                  <p className="mt-3 text-[10px] leading-5 text-emerald-800">
                    The AWB is assigned, but the pickup has not yet been
                    requested.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold text-[#20392e]">
                        Available courier options
                      </h3>

                      <p className="mt-1 text-[10px] text-[#89968a]">
                        Compare charges and estimated delivery.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => void loadCourierOptions()}
                      disabled={courierLoading}
                      className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-[#dfe8dc] bg-white px-3 py-2 text-[10px] font-bold text-[#315b45] hover:bg-[#f0f6ed] disabled:opacity-50"
                    >
                      <RefreshCw
                        size={12}
                        className={
                          courierLoading ? "animate-spin" : ""
                        }
                      />
                      Refresh
                    </button>
                  </div>

                  {courierLoading ? (
                    <div className="flex min-h-28 items-center justify-center gap-2 text-xs text-[#647568]">
                      <Loader2 size={17} className="animate-spin" />
                      Checking courier availability...
                    </div>
                  ) : couriers.length === 0 ? (
                    <div className="rounded-xl border border-[#e7ece3] bg-white p-4 text-xs text-[#788478]">
                      No courier options are currently available. Verify
                      the pickup and delivery PIN codes and retry.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {couriers.map((courier) => {
                        const selected =
                          selectedCourierId === courier.courierId;

                        const recommended =
                          recommendedCourierId === courier.courierId;

                        return (
                          <button
                            key={courier.courierId}
                            type="button"
                            onClick={() =>
                              setSelectedCourierId(courier.courierId)
                            }
                            className={`w-full rounded-xl border p-3 text-left transition ${
                              selected
                                ? "border-[#398878] bg-[#eef6ed] ring-1 ring-[#398878]"
                                : "border-[#e7ece3] bg-white hover:bg-[#fbfcfa]"
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="flex items-start gap-2">
                                <span
                                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                                    selected
                                      ? "border-[#247744] bg-[#247744]"
                                      : "border-[#bdc9ba] bg-white"
                                  }`}
                                >
                                  {selected && (
                                    <span className="h-1.5 w-1.5 rounded-full bg-white" />
                                  )}
                                </span>

                                <div>
                                  <p className="text-xs font-bold text-[#20392e]">
                                    {courier.courierName}
                                  </p>

                                  <p className="mt-1 text-[9px] text-[#89968a]">
                                    Courier ID: {courier.courierId}
                                  </p>
                                </div>
                              </div>

                              <div className="text-right">
                                <p className="text-sm font-bold text-[#247744]">
                                  {courier.rate !== null
                                    ? currency(courier.rate)
                                    : "Rate unavailable"}
                                </p>

                                {recommended && (
                                  <span className="mt-1 inline-block rounded-full bg-emerald-100 px-2 py-1 text-[8px] font-bold text-emerald-800">
                                    Recommended
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 pl-6 text-[10px] text-[#788478]">
                              {courier.estimatedDeliveryDays !== null && (
                                <span>
                                  Estimated:{" "}
                                  {courier.estimatedDeliveryDays} days
                                </span>
                              )}

                              {courier.estimatedDeliveryDate && (
                                <span>
                                  ETA: {courier.estimatedDeliveryDate}
                                </span>
                              )}

                              {courier.rating !== null && (
                                <span>
                                  Rating: {courier.rating}/5
                                </span>
                              )}

                              <span>
                                COD:{" "}
                                {courier.codAvailable
                                  ? "Available"
                                  : "Not available"}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => void assignCourier()}
                    disabled={
                      assigning ||
                      courierLoading ||
                      selectedCourierId === null ||
                      couriers.length === 0
                    }
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#247744] px-5 text-xs font-bold text-white hover:bg-[#1d6037] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {assigning ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <Truck size={15} />
                    )}

                    {assigning
                      ? "Assigning AWB..."
                      : "Assign selected courier and generate AWB"}
                  </button>
                </>
              )}

              <div className="rounded-xl bg-[#f1f5ef] p-3 text-[10px] leading-5 text-[#647568]">
                <strong>Next:</strong> After a successful AWB assignment,
                we&apos;ll add the separate pickup request and manifest workflow.
                This screen does not book a pickup.
              </div>

              <div className="flex justify-end border-t border-[#e6ece2] pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-10 rounded-xl bg-[#247744] px-5 text-xs font-bold text-white hover:bg-[#1d6037]"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
