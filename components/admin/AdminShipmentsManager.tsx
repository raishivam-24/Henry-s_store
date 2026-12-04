
"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import AdminShiprocketOrderPanel from "@/components/admin/AdminShiprocketOrderPanel";
import AdminShiprocketFulfillmentPanel from "@/components/admin/AdminShiprocketFulfillmentPanel";

import {
  Search,
  RefreshCw,
  Truck,
  Package,
  Clock3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  X,
  ExternalLink,
  Loader2,
  AlertTriangle,
  FileText,
} from "lucide-react";

// --------------------------------
// Types
// --------------------------------

type OrderStatus =
  | "PLACED"
  | "CONFIRMED"
  | "PROCESSING"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED";

type ShipmentStatus =
  | "NOT_CREATED"
  | "READY_TO_SHIP"
  | "PICKUP_SCHEDULED"
  | "PICKED_UP"
  | "IN_TRANSIT"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "RTO"
  | "CANCELLED"
  | "EXCEPTION";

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

type ShipmentEvent = {
  status: ShipmentStatus;
  message?: string;
  source?: "MANUAL" | "SHIPROCKET";
  occurredAt?: string;
};

type Shipment = {
  provider?: "MANUAL" | "SHIPROCKET";
  status?: ShipmentStatus;

  courierName?: string;
  awbCode?: string;
  trackingUrl?: string;
  shipmentId?: string;
  shiprocketOrderId?: string;

  pickupLocation?: string;
  pickupPostcode?: string;

  packageDetails?: {
    weight: number;
    length: number;
    breadth: number;
    height: number;
  };

  pickupScheduledAt?: string | null;

  pickupRequestStatus?: PickupRequestStatus;
  pickupRequestedAt?: string | null;
  pickupReference?: string;
  pickupRequestError?: string;

  manifestStatus?: ManifestStatus;
  manifestUrl?: string;
  manifestGeneratedAt?: string | null;
  manifestError?: string;

  events?: ShipmentEvent[];
};

type ShipmentOrder = {
  _id: string;
  orderStatus: OrderStatus;
  total: number;
  createdAt?: string;

  user?: {
    name?: string;
    email?: string;
    phone?: string;
  } | string;

  shippingAddress?: {
    name?: string;
    phone?: string;
    addressLine?: string;
    city?: string;
    state?: string;
    pincode?: string;
  };

  shipment?: Shipment;
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

type Summary = {
  total?: number;
  needsShipment?: number;
  active?: number;
  delivered?: number;
  activeShipments?: number;
  deliveredShipments?: number;
};

type ApiResult = {
  success?: boolean;
  message?: string;

  shipments?: ShipmentOrder[];
  orders?: ShipmentOrder[];

  order?: ShipmentOrder;

  pagination?: Pagination;
  summary?: Summary;
};

type Filter =
  | "ALL"
  | "NEEDS_SHIPMENT"
  | "ACTIVE"
  | "DELIVERED";

type ModalMode = "CREATE" | "UPDATE";

// --------------------------------
// Constants
// --------------------------------

const FILTERS: { value: Filter; label: string }[] = [
  { value: "ALL", label: "All orders" },
  { value: "NEEDS_SHIPMENT", label: "Needs shipment" },
  { value: "ACTIVE", label: "Active shipments" },
  { value: "DELIVERED", label: "Delivered" },
];

const NEXT_STATUSES: Partial<
  Record<ShipmentStatus, ShipmentStatus[]>
> = {
  READY_TO_SHIP: [
    "PICKUP_SCHEDULED",
    "PICKED_UP",
    "IN_TRANSIT",
    "CANCELLED",
    "EXCEPTION",
  ],

  PICKUP_SCHEDULED: [
    "PICKED_UP",
    "IN_TRANSIT",
    "CANCELLED",
    "EXCEPTION",
  ],

  PICKED_UP: [
    "IN_TRANSIT",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "RTO",
    "EXCEPTION",
  ],

  IN_TRANSIT: [
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "RTO",
    "EXCEPTION",
  ],

  OUT_FOR_DELIVERY: [
    "DELIVERED",
    "RTO",
    "EXCEPTION",
  ],

  EXCEPTION: [
    "IN_TRANSIT",
    "OUT_FOR_DELIVERY",
    "RTO",
    "CANCELLED",
  ],
};

const EMPTY_PAGINATION: Pagination = {
  page: 1,
  limit: 10,
  total: 0,
  totalPages: 0,
};

// --------------------------------
// Utility functions
// --------------------------------

const currency = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);

function orderNumber(id: string) {
  return id.slice(-8).toUpperCase();
}

function label(value?: string) {
  return (value || "NOT CREATED")
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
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

function shipmentStyle(status?: ShipmentStatus) {
  switch (status) {
    case "DELIVERED":
      return "bg-emerald-50 text-emerald-700 ring-emerald-100";

    case "CANCELLED":
    case "RTO":
    case "EXCEPTION":
      return "bg-red-50 text-red-700 ring-red-100";

    case "IN_TRANSIT":
    case "OUT_FOR_DELIVERY":
    case "PICKED_UP":
      return "bg-blue-50 text-blue-700 ring-blue-100";

    case "PICKUP_SCHEDULED":
      return "bg-violet-50 text-violet-700 ring-violet-100";

    case "READY_TO_SHIP":
      return "bg-amber-50 text-amber-700 ring-amber-100";

    default:
      return "bg-gray-100 text-gray-600 ring-gray-200";
  }
}

function customerName(order: ShipmentOrder) {
  if (
    order.user &&
    typeof order.user === "object" &&
    order.user.name
  ) {
    return order.user.name;
  }

  return order.shippingAddress?.name || "Customer";
}

function customerPhone(order: ShipmentOrder) {
  if (
    order.user &&
    typeof order.user === "object" &&
    order.user.phone
  ) {
    return order.user.phone;
  }

  return order.shippingAddress?.phone || "";
}

function isEligibleForShipment(order: ShipmentOrder) {
  return (
    order.orderStatus === "PROCESSING" &&
    (
      !order.shipment?.status ||
      order.shipment.status === "NOT_CREATED"
    )
  );
}

function isShiprocketManaged(order: ShipmentOrder) {
  return (
    order.shipment?.provider === "SHIPROCKET" &&
    Boolean(order.shipment.shiprocketOrderId)
  );
}

// --------------------------------
// Main component
// --------------------------------

export default function AdminShipmentsManager() {
  const [orders, setOrders] = useState<ShipmentOrder[]>([]);

  const [filter, setFilter] = useState<Filter>("ALL");

  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");

  const [pagination, setPagination] =
    useState<Pagination>(EMPTY_PAGINATION);

  const [summary, setSummary] = useState<Summary>({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  // Manual shipment dialog
  const [selected, setSelected] = useState<ShipmentOrder | null>(null);

  const [modalMode, setModalMode] =
    useState<ModalMode | null>(null);

  const [courierName, setCourierName] = useState("");
  const [awbCode, setAwbCode] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");

  const [nextStatus, setNextStatus] =
    useState<ShipmentStatus | "">("");

  const [eventMessage, setEventMessage] = useState("");

  // Automated Shiprocket order and AWB panel
  const [shiprocketOrderTarget, setShiprocketOrderTarget] =
    useState<ShipmentOrder | null>(null);

  // Pickup and manifest panel
  const [shiprocketFulfillmentTarget, setShiprocketFulfillmentTarget] =
    useState<ShipmentOrder | null>(null);

  // --------------------------------
  // Fetch shipment list
  // --------------------------------

  const loadShipments = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(pagination.page),
        status: filter,
        limit: "10",
      });

      if (search) {
        params.set("search", search);
      }

      const response = await fetch(
        `/api/admin/shipping/shipments?${params.toString()}`,
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Unable to load shipments."
        );
      }

      // The current backend returns `orders`.
      // `shipments` is retained as a compatibility fallback.
      const receivedOrders = Array.isArray(result.orders)
        ? result.orders
        : Array.isArray(result.shipments)
          ? result.shipments
          : [];

      setOrders(receivedOrders);

      if (result.pagination) {
        setPagination((current) => ({
          ...current,
          ...result.pagination,
        }));
      }

      setSummary({
        total:
          result.summary?.total ??
          result.pagination?.total ??
          0,

        needsShipment:
          result.summary?.needsShipment ?? 0,

        active:
          result.summary?.active ??
          result.summary?.activeShipments ??
          0,

        delivered:
          result.summary?.delivered ??
          result.summary?.deliveredShipments ??
          0,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load shipments."
      );
    } finally {
      setLoading(false);
    }
  }, [pagination.page, filter, search]);

  useEffect(() => {
    void loadShipments();
  }, [loadShipments]);

  // --------------------------------
  // Search and filters
  // --------------------------------

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setPagination((current) => ({
      ...current,
      page: 1,
    }));

    setSearch(searchDraft.trim());
  }

  function changeFilter(value: Filter) {
    setFilter(value);

    setPagination((current) => ({
      ...current,
      page: 1,
    }));

    setNotice("");
  }

  // --------------------------------
  // Manual shipment modal
  // --------------------------------

  function openCreate(order: ShipmentOrder) {
    setSelected(order);

    setCourierName("");
    setAwbCode("");
    setTrackingUrl("");
    setEventMessage("");

    setModalMode("CREATE");

    setNotice("");
    setError("");
  }

  function openUpdate(order: ShipmentOrder) {
    const currentStatus = order.shipment?.status;

    if (!currentStatus) return;

    if (order.shipment?.provider !== "MANUAL") {
      return;
    }

    const allowed = NEXT_STATUSES[currentStatus] || [];

    if (allowed.length === 0) return;

    setSelected(order);
    setNextStatus(allowed[0]);
    setEventMessage("");

    setModalMode("UPDATE");

    setNotice("");
    setError("");
  }

  function closeModal() {
    if (busy) return;

    setSelected(null);
    setModalMode(null);
  }

  // --------------------------------
  // Create or update manual shipment
  // --------------------------------

  async function submitShipment(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!selected || busy || !modalMode) return;

    setBusy(true);
    setError("");
    setNotice("");

    try {
      // The backend explicitly requires an action property.
      const payload =
        modalMode === "CREATE"
          ? {
              action: "create",
              courierName: courierName.trim(),
              awbCode: awbCode.trim(),
              ...(trackingUrl.trim()
                ? { trackingUrl: trackingUrl.trim() }
                : {}),
            }
          : {
              action: "update",
              status: nextStatus,
              message: eventMessage.trim(),
            };

      const response = await fetch(
        `/api/admin/shipping/shipments/${encodeURIComponent(
          selected._id
        )}`,
        {
          method: "PATCH",
          credentials: "include",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }
      );

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Unable to update shipment."
        );
      }

      setNotice(
        result.message ||
          (
            modalMode === "CREATE"
              ? "Manual shipment created successfully."
              : "Shipment status updated successfully."
          )
      );

      setSelected(null);
      setModalMode(null);

      await loadShipments();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update shipment."
      );
    } finally {
      setBusy(false);
    }
  }

  // --------------------------------
  // Open Shiprocket order panel
  // --------------------------------

  function openShiprocketOrder(order: ShipmentOrder) {
    setShiprocketOrderTarget(order);
    setError("");
    setNotice("");
  }

  function closeShiprocketOrder() {
    setShiprocketOrderTarget(null);
  }

  // --------------------------------
  // Open pickup and manifest panel
  // --------------------------------

  function openShiprocketFulfillment(order: ShipmentOrder) {
    if (
      order.shipment?.provider !== "SHIPROCKET" ||
      !order.shipment.awbCode
    ) {
      setError(
        "An assigned Shiprocket AWB is required before pickup and manifest actions."
      );
      return;
    }

    setShiprocketFulfillmentTarget(order);
    setError("");
    setNotice("");
  }

  function closeShiprocketFulfillment() {
    setShiprocketFulfillmentTarget(null);
  }

  // --------------------------------
  // Pagination
  // --------------------------------

  const totalPages = Math.max(
    1,
    pagination.totalPages
  );

  // --------------------------------
  // Main interface
  // --------------------------------

  return (
    <main className="min-h-screen min-w-0 bg-[#f7f8f2] px-3 py-5 sm:px-5 sm:py-7 lg:px-8 lg:py-8">
      <div className="mx-auto max-w-[1450px]">

        {/* Header */}
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#398878]">
              Workspace / Operations
            </p>

            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#20392e] sm:text-3xl">
              Shipment Management
            </h1>

            <p className="mt-2 max-w-xl text-xs leading-5 text-[#788478]">
              Manage courier details, create Shiprocket orders,
              assign AWBs, request pickups and generate shipment
              manifests.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadShipments()}
            disabled={loading}
            className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-xl border border-[#dfe8dc] bg-white px-4 text-xs font-bold text-[#315b45] transition hover:bg-[#f0f6ed] disabled:opacity-50 sm:self-auto"
          >
            <RefreshCw
              size={14}
              className={loading ? "animate-spin" : ""}
            />
            Refresh
          </button>
        </div>

        {/* Summary cards */}
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            {
              title: "Total orders",
              value: summary.total ?? pagination.total,
              icon: Package,
            },
            {
              title: "Needs shipment",
              value: summary.needsShipment ?? 0,
              icon: Clock3,
            },
            {
              title: "Active shipments",
              value: summary.active ?? 0,
              icon: Truck,
            },
            {
              title: "Delivered",
              value: summary.delivered ?? 0,
              icon: CheckCircle2,
            },
          ].map((item) => {
            const Icon = item.icon;

            return (
              <div
                key={item.title}
                className="rounded-2xl border border-[#e5ebe1] bg-white p-4 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold text-[#89968a]">
                    {item.title}
                  </p>

                  <Icon
                    size={16}
                    className="text-[#398878]"
                  />
                </div>

                <p className="mt-3 text-2xl font-bold text-[#20392e]">
                  {item.value}
                </p>
              </div>
            );
          })}
        </div>

        {/* Success notice */}
        {notice && (
          <div className="mb-4 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
            {notice}
          </div>
        )}

        {/* Error notice */}
        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-xs text-red-700">
            <AlertTriangle
              size={15}
              className="mt-0.5 shrink-0"
            />
            <p>{error}</p>
          </div>
        )}

        {/* Shipment table */}
        <section className="overflow-hidden rounded-2xl border border-[#e5ebe1] bg-white shadow-sm">

          {/* Search and filters */}
          <div className="border-b border-[#edf0e9] p-4 sm:p-5">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">

              <div className="flex flex-wrap gap-2">
                {FILTERS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => changeFilter(item.value)}
                    className={`rounded-full px-3.5 py-2 text-[10px] font-bold transition ${
                      filter === item.value
                        ? "bg-[#247744] text-white"
                        : "border border-[#e4eae1] bg-white text-[#657568] hover:bg-[#f2f6ef]"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <form
                onSubmit={applySearch}
                className="flex w-full gap-2 xl:max-w-sm"
              >
                <div className="relative min-w-0 flex-1">
                  <Search
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-[#98a397]"
                  />

                  <input
                    value={searchDraft}
                    onChange={(event) =>
                      setSearchDraft(event.target.value)
                    }
                    placeholder="Search order ID or customer..."
                    className="h-10 w-full rounded-xl border border-[#e2e9df] bg-[#fbfcfa] pl-9 pr-3 text-xs text-[#20392e] outline-none transition focus:border-[#398878]"
                  />
                </div>

                <button
                  type="submit"
                  className="h-10 rounded-xl bg-[#20392e] px-4 text-xs font-bold text-white hover:bg-[#315b45]"
                >
                  Search
                </button>
              </form>
            </div>
          </div>

          {/* Loading */}
          {loading ? (
            <div className="flex min-h-64 items-center justify-center gap-3 text-xs text-[#788478]">
              <Loader2
                size={18}
                className="animate-spin"
              />
              Loading shipments...
            </div>
          ) : orders.length === 0 ? (
            /* Empty state */
            <div className="flex min-h-64 flex-col items-center justify-center px-5 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#eef5eb] text-[#398878]">
                <Truck size={25} />
              </div>

              <h3 className="mt-4 text-sm font-bold text-[#20392e]">
                No orders found
              </h3>

              <p className="mt-1 max-w-sm text-xs leading-5 text-[#89968a]">
                Orders matching this filter will appear here.
                A shipment can be created once an order is being
                processed.
              </p>
            </div>
          ) : (
            <>
              {/* Order rows */}
              <div className="divide-y divide-[#edf0e9]">
                {orders.map((order) => {
                  const shipmentStatus =
                    order.shipment?.status || "NOT_CREATED";

                  const canCreate =
                    isEligibleForShipment(order);

                  const allowed =
                    NEXT_STATUSES[shipmentStatus] || [];

                  const canUpdate =
                    order.shipment?.provider === "MANUAL" &&
                    Boolean(order.shipment?.status) &&
                    allowed.length > 0;

                  const hasShiprocketOrder =
                    isShiprocketManaged(order);

                  const hasAssignedShiprocketAwb =
                    hasShiprocketOrder &&
                    Boolean(order.shipment?.awbCode);

                  const pickupStatus =
                    order.shipment?.pickupRequestStatus ||
                    "NOT_REQUESTED";

                  const manifestStatus =
                    order.shipment?.manifestStatus ||
                    "NOT_GENERATED";

                  return (
                    <article
                      key={order._id}
                      className="p-4 transition hover:bg-[#fbfcfa] sm:p-5"
                    >
                      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">

                        {/* Order details */}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-xs font-bold text-[#20392e]">
                              Order #{orderNumber(order._id)}
                            </p>

                            <span
                              className={`inline-flex rounded-full px-2.5 py-1 text-[9px] font-bold uppercase ring-1 ring-inset ${shipmentStyle(
                                shipmentStatus
                              )}`}
                            >
                              {label(shipmentStatus)}
                            </span>

                            {order.shipment?.provider && (
                              <span className="rounded-full bg-[#f1f5ef] px-2.5 py-1 text-[9px] font-bold text-[#647568]">
                                {order.shipment.provider}
                              </span>
                            )}
                          </div>

                          <p className="mt-2 text-xs font-semibold text-[#315b45]">
                            {customerName(order)}
                          </p>

                          <p className="mt-1 text-[10px] text-[#89968a]">
                            {customerPhone(order) ||
                              "Phone unavailable"}
                            {" · "}
                            {formatDate(order.createdAt)}
                          </p>

                          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[10px] text-[#788478]">
                            <span>
                              Order status:{" "}
                              <strong className="text-[#536557]">
                                {label(order.orderStatus)}
                              </strong>
                            </span>

                            <span>
                              Amount:{" "}
                              <strong className="text-[#536557]">
                                {currency(order.total)}
                              </strong>
                            </span>

                            {order.shipment?.courierName && (
                              <span>
                                Courier:{" "}
                                <strong className="text-[#536557]">
                                  {order.shipment.courierName}
                                </strong>
                              </span>
                            )}

                            {order.shipment?.awbCode && (
                              <span>
                                AWB:{" "}
                                <strong className="text-[#536557]">
                                  {order.shipment.awbCode}
                                </strong>
                              </span>
                            )}

                            {order.shipment?.shiprocketOrderId && (
                              <span>
                                Shiprocket ID:{" "}
                                <strong className="text-[#536557]">
                                  {order.shipment.shiprocketOrderId}
                                </strong>
                              </span>
                            )}
                          </div>

                          {order.shipment?.packageDetails && (
                            <p className="mt-2 text-[10px] text-[#89968a]">
                              Parcel:{" "}
                              {order.shipment.packageDetails.weight} kg{" "}
                              ·{" "}
                              {order.shipment.packageDetails.length} ×{" "}
                              {order.shipment.packageDetails.breadth} ×{" "}
                              {order.shipment.packageDetails.height} cm
                            </p>
                          )}

                          {hasShiprocketOrder && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              <span className="rounded-full bg-[#f1f5ef] px-2.5 py-1 text-[9px] font-semibold text-[#647568]">
                                Pickup: {label(pickupStatus)}
                              </span>

                              <span className="rounded-full bg-[#f1f5ef] px-2.5 py-1 text-[9px] font-semibold text-[#647568]">
                                Manifest: {label(manifestStatus)}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="flex flex-wrap gap-2 xl:justify-end">

                          {/* New shipment */}
                          {canCreate && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  openShiprocketOrder(order)
                                }
                                className="inline-flex min-h-9 items-center justify-center gap-2 rounded-xl bg-[#247744] px-3.5 py-2 text-[10px] font-bold text-white transition hover:bg-[#1d6037]"
                              >
                                <Truck size={13} />
                                Create with Shiprocket
                              </button>

                              <button
                                type="button"
                                onClick={() => openCreate(order)}
                                className="inline-flex min-h-9 items-center justify-center gap-2 rounded-xl border border-[#dfe8dc] bg-white px-3.5 py-2 text-[10px] font-bold text-[#315b45] transition hover:bg-[#f0f6ed]"
                              >
                                Manual shipment
                              </button>
                            </>
                          )}

                          {/* Existing Shiprocket order */}
                          {hasShiprocketOrder && (
                            <button
                              type="button"
                              onClick={() =>
                                openShiprocketOrder(order)
                              }
                              className="inline-flex min-h-9 items-center justify-center gap-2 rounded-xl border border-[#dfe8dc] bg-white px-3.5 py-2 text-[10px] font-bold text-[#315b45] transition hover:bg-[#f0f6ed]"
                            >
                              <Truck size={13} />
                              Courier / AWB
                            </button>
                          )}

                          {/* Pickup and manifest */}
                          {hasAssignedShiprocketAwb && (
                            <button
                              type="button"
                              onClick={() =>
                                openShiprocketFulfillment(order)
                              }
                              className="inline-flex min-h-9 items-center justify-center gap-2 rounded-xl bg-[#247744] px-3.5 py-2 text-[10px] font-bold text-white transition hover:bg-[#1d6037]"
                            >
                              <Package size={13} />
                              Pickup & Manifest
                            </button>
                          )}

                          {/* Manual shipment status */}
                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => openUpdate(order)}
                              className="inline-flex min-h-9 items-center justify-center gap-2 rounded-xl border border-[#dfe8dc] bg-white px-3.5 py-2 text-[10px] font-bold text-[#315b45] transition hover:bg-[#f0f6ed]"
                            >
                              Update status
                            </button>
                          )}

                          {/* Tracking URL */}
                          {order.shipment?.trackingUrl && (
                            <a
                              href={order.shipment.trackingUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex min-h-9 items-center justify-center gap-2 rounded-xl border border-[#dfe8dc] bg-white px-3.5 py-2 text-[10px] font-bold text-[#315b45] transition hover:bg-[#f0f6ed]"
                            >
                              Track
                              <ExternalLink size={12} />
                            </a>
                          )}

                          {/* Manifest link */}
                          {order.shipment?.manifestUrl && (
                            <a
                              href={order.shipment.manifestUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex min-h-9 items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-[10px] font-bold text-emerald-800 transition hover:bg-emerald-100"
                            >
                              Manifest
                              <FileText size={12} />
                            </a>
                          )}
                        </div>
                      </div>

                      {/* Latest shipment update */}
                      {order.shipment?.events &&
                        order.shipment.events.length > 0 && (
                          <div className="mt-4 border-t border-[#edf0e9] pt-3">
                            <p className="text-[9px] font-bold uppercase tracking-wide text-[#89968a]">
                              Latest update
                            </p>

                            {(() => {
                              const latestEvent =
                                order.shipment.events[
                                  order.shipment.events.length - 1
                                ];

                              return (
                                <p className="mt-1 text-[10px] text-[#536557]">
                                  {latestEvent?.message ||
                                    label(latestEvent?.status)}
                                  {" · "}
                                  {formatDate(
                                    latestEvent?.occurredAt
                                  )}
                                  {latestEvent?.source
                                    ? ` · ${latestEvent.source}`
                                    : ""}
                                </p>
                              );
                            })()}
                          </div>
                        )}
                    </article>
                  );
                })}
              </div>

              {/* Pagination */}
              <div className="flex flex-col gap-3 border-t border-[#edf0e9] px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[10px] text-[#89968a]">
                  {pagination.total} orders · Page{" "}
                  {pagination.page} of {totalPages}
                </p>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPagination((current) => ({
                        ...current,
                        page: Math.max(1, current.page - 1),
                      }))
                    }
                    disabled={pagination.page <= 1 || loading}
                    className="inline-flex h-9 items-center gap-1 rounded-full border border-[#e1e8df] px-3 text-[10px] font-semibold text-[#536557] hover:bg-[#f1f5ef] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronLeft size={14} />
                    Previous
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setPagination((current) => ({
                        ...current,
                        page: Math.min(
                          totalPages,
                          current.page + 1
                        ),
                      }))
                    }
                    disabled={
                      pagination.page >= totalPages || loading
                    }
                    className="inline-flex h-9 items-center gap-1 rounded-full border border-[#e1e8df] px-3 text-[10px] font-semibold text-[#536557] hover:bg-[#f1f5ef] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Next
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {/* --------------------------------
          Manual shipment dialog
      -------------------------------- */}

      {selected && modalMode && (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-[#173b2b]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
          <button
            type="button"
            aria-label="Close shipment dialog"
            onClick={closeModal}
            className="absolute inset-0"
          />

          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="shipment-modal-title"
            className="relative z-10 max-h-[94dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-[#f9fbf7] shadow-2xl sm:rounded-2xl"
          >
            {/* Modal header */}
            <header className="flex items-center justify-between border-b border-[#e6ece2] bg-white px-5 py-4">
              <div>
                <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#398878]">
                  Order #{orderNumber(selected._id)}
                </p>

                <h2
                  id="shipment-modal-title"
                  className="mt-1 text-base font-bold text-[#20392e]"
                >
                  {modalMode === "CREATE"
                    ? "Add courier details"
                    : "Update shipment status"}
                </h2>
              </div>

              <button
                type="button"
                onClick={closeModal}
                disabled={busy}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#e3e9df] bg-white text-[#536557] hover:bg-[#f1f5ef] disabled:opacity-40"
              >
                <X size={17} />
              </button>
            </header>

            {/* Modal content */}
            <form
              onSubmit={submitShipment}
              className="space-y-4 p-5"
            >
              {modalMode === "CREATE" ? (
                <>
                  <div className="rounded-xl border border-amber-100 bg-amber-50 px-3 py-3 text-[10px] leading-5 text-amber-800">
                    Enter the courier and AWB details from the
                    courier booking. This records a manual shipment;
                    it does not book a pickup with Shiprocket.
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[10px] font-bold text-[#536557]">
                      Courier name
                    </label>

                    <input
                      required
                      minLength={2}
                      maxLength={100}
                      value={courierName}
                      onChange={(event) =>
                        setCourierName(event.target.value)
                      }
                      placeholder="e.g. Delhivery, Blue Dart"
                      className="h-11 w-full rounded-xl border border-[#e2e9df] bg-white px-3 text-xs text-[#20392e] outline-none focus:border-[#398878]"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[10px] font-bold text-[#536557]">
                      AWB / tracking number
                    </label>

                    <input
                      required
                      minLength={2}
                      maxLength={100}
                      value={awbCode}
                      onChange={(event) =>
                        setAwbCode(event.target.value)
                      }
                      placeholder="Enter courier AWB number"
                      className="h-11 w-full rounded-xl border border-[#e2e9df] bg-white px-3 text-xs text-[#20392e] outline-none focus:border-[#398878]"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[10px] font-bold text-[#536557]">
                      Tracking URL (optional)
                    </label>

                    <input
                      type="url"
                      maxLength={1000}
                      value={trackingUrl}
                      onChange={(event) =>
                        setTrackingUrl(event.target.value)
                      }
                      placeholder="https://..."
                      className="h-11 w-full rounded-xl border border-[#e2e9df] bg-white px-3 text-xs text-[#20392e] outline-none focus:border-[#398878]"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="mb-1.5 block text-[10px] font-bold text-[#536557]">
                      New shipment status
                    </label>

                    <select
                      required
                      value={nextStatus}
                      onChange={(event) =>
                        setNextStatus(
                          event.target.value as ShipmentStatus
                        )
                      }
                      className="h-11 w-full rounded-xl border border-[#e2e9df] bg-white px-3 text-xs text-[#20392e] outline-none focus:border-[#398878]"
                    >
                      {(NEXT_STATUSES[
                        selected.shipment?.status || "NOT_CREATED"
                      ] || []).map((status) => (
                        <option key={status} value={status}>
                          {label(status)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[10px] font-bold text-[#536557]">
                      Update note (optional)
                    </label>

                    <textarea
                      rows={3}
                      maxLength={300}
                      value={eventMessage}
                      onChange={(event) =>
                        setEventMessage(event.target.value)
                      }
                      placeholder="Add a note about this shipment update..."
                      className="w-full resize-y rounded-xl border border-[#e2e9df] bg-white px-3 py-3 text-xs text-[#20392e] outline-none focus:border-[#398878]"
                    />
                  </div>
                </>
              )}

              {/* Modal actions */}
              <div className="flex flex-col-reverse gap-2 border-t border-[#e6ece2] pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={busy}
                  className="min-h-10 rounded-xl border border-[#dfe8dc] bg-white px-4 text-xs font-bold text-[#536557] hover:bg-[#f1f5ef] disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={
                    busy ||
                    (modalMode === "UPDATE" && !nextStatus) ||
                    (
                      modalMode === "CREATE" &&
                      (
                        courierName.trim().length < 2 ||
                        awbCode.trim().length < 2
                      )
                    )
                  }
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#247744] px-5 text-xs font-bold text-white hover:bg-[#1d6037] disabled:opacity-50"
                >
                  {busy && (
                    <Loader2
                      size={14}
                      className="animate-spin"
                    />
                  )}

                  {busy
                    ? "Saving..."
                    : modalMode === "CREATE"
                      ? "Save shipment"
                      : "Update shipment"}
                </button>
              </div>
            </form>

            {/* Shipment event history */}
            {selected.shipment?.events &&
              selected.shipment.events.length > 0 && (
                <div className="border-t border-[#e6ece2] px-5 py-4">
                  <h3 className="text-xs font-bold text-[#20392e]">
                    Previous shipment updates
                  </h3>

                  <div className="mt-3 space-y-3">
                    {[...selected.shipment.events]
                      .reverse()
                      .map((event, index) => (
                        <div
                          key={`${event.status}-${event.occurredAt || index}`}
                          className="flex gap-3"
                        >
                          <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#398878]" />

                          <div className="min-w-0">
                            <p className="text-[10px] font-bold text-[#315b45]">
                              {label(event.status)}
                            </p>

                            {event.message && (
                              <p className="mt-1 text-[10px] text-[#788478]">
                                {event.message}
                              </p>
                            )}

                            <p className="mt-1 text-[9px] text-[#9aa498]">
                              {formatDate(event.occurredAt)}
                              {event.source
                                ? ` · ${event.source}`
                                : ""}
                            </p>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}
          </section>
        </div>
      )}

      {/* --------------------------------
          Shiprocket order and AWB panel
      -------------------------------- */}

      {shiprocketOrderTarget && (
        <AdminShiprocketOrderPanel
          orderId={shiprocketOrderTarget._id}
          existingShiprocketOrderId={
            shiprocketOrderTarget.shipment?.shiprocketOrderId
          }
          existingShipmentId={
            shiprocketOrderTarget.shipment?.shipmentId
          }
          existingPackageDetails={
            shiprocketOrderTarget.shipment?.packageDetails
          }
          onClose={closeShiprocketOrder}
          onOrderCreated={loadShipments}
        />
      )}

      {/* --------------------------------
          Shiprocket pickup and manifest panel
      -------------------------------- */}

      {shiprocketFulfillmentTarget?.shipment && (
        <AdminShiprocketFulfillmentPanel
          orderId={shiprocketFulfillmentTarget._id}

          awbCode={shiprocketFulfillmentTarget.shipment.awbCode ?? ""}
courierName={shiprocketFulfillmentTarget.shipment.courierName ?? ""}

          pickupRequestStatus={
            shiprocketFulfillmentTarget.shipment.pickupRequestStatus
          }

          pickupReference={
            shiprocketFulfillmentTarget.shipment.pickupReference
          }

          pickupRequestedAt={
            shiprocketFulfillmentTarget.shipment.pickupRequestedAt
          }

          pickupScheduledAt={
            shiprocketFulfillmentTarget.shipment.pickupScheduledAt
          }

          pickupRequestError={
            shiprocketFulfillmentTarget.shipment.pickupRequestError
          }

          manifestStatus={
            shiprocketFulfillmentTarget.shipment.manifestStatus
          }

          manifestUrl={
            shiprocketFulfillmentTarget.shipment.manifestUrl
          }

          manifestGeneratedAt={
            shiprocketFulfillmentTarget.shipment.manifestGeneratedAt
          }

          manifestError={
            shiprocketFulfillmentTarget.shipment.manifestError
          }

          onClose={closeShiprocketFulfillment}
          onUpdated={loadShipments}
        />
      )}
    </main>
  );
}
