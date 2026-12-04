
"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Search,
  RefreshCw,
  Truck,
  Package,
  Clock3,
  CheckCircle2,
  AlertTriangle,
  Eye,
  ChevronLeft,
  ChevronRight,
  X,
  MapPin,
  Phone,
  Loader2,
  ExternalLink,
  Plus,
  Save,
  PackageCheck,
} from "lucide-react";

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

type ShipmentEvent = {
  status: ShipmentStatus;
  message: string;
  source: "MANUAL" | "SHIPROCKET";
  occurredAt: string;
};

type Shipment = {
  provider: "MANUAL" | "SHIPROCKET";
  status: ShipmentStatus;
  courierName: string;
  awbCode: string;
  trackingUrl: string;
  shipmentId: string;
  pickupScheduledAt: string | null;
  events: ShipmentEvent[];
};

type OrderItem = {
  name: string;
  quantity: number;
  price: number;
};

type ShippingAddress = {
  name: string;
  phone: string;
  addressLine: string;
  city: string;
  state: string;
  pincode: string;
};

type Customer = {
  _id?: string;
  name?: string;
  email?: string;
  phone?: string;
} | null;

type ShipmentOrder = {
  _id: string;
  user?: Customer | string;
  items: OrderItem[];
  shippingAddress: ShippingAddress;
  total: number;
  paymentMethod: "COD" | "ONLINE";
  paymentStatus: "PENDING" | "PAID" | "FAILED";
  orderStatus: OrderStatus;
  shipment: Shipment;
  createdAt?: string;
  updatedAt?: string;
};

type Summary = {
  needsShipment: number;
  activeShipments: number;
  deliveredShipments: number;
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

type ApiResult = {
  success?: boolean;
  message?: string;
  orders?: ShipmentOrder[];
  order?: ShipmentOrder;
  summary?: Summary;
  pagination?: Pagination;
};

type ShipmentFilter =
  | "ALL"
  | "NEEDS_SHIPMENT"
  | "ACTIVE"
  | "DELIVERED";

const EMPTY_SUMMARY: Summary = {
  needsShipment: 0,
  activeShipments: 0,
  deliveredShipments: 0,
};

const EMPTY_PAGINATION: Pagination = {
  page: 1,
  limit: 10,
  total: 0,
  totalPages: 0,
};

const NEXT_SHIPMENT_STATUSES: Partial<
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

const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  NOT_CREATED: "Not created",
  READY_TO_SHIP: "Ready to ship",
  PICKUP_SCHEDULED: "Pickup scheduled",
  PICKED_UP: "Picked up",
  IN_TRANSIT: "In transit",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  RTO: "Return to origin",
  CANCELLED: "Cancelled",
  EXCEPTION: "Exception",
};

function currency(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

function formatDate(value?: string | null): string {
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

function shortId(id: string): string {
  return id.slice(-8).toUpperCase();
}

function customerName(order: ShipmentOrder): string {
  if (
    order.user &&
    typeof order.user === "object" &&
    order.user.name
  ) {
    return order.user.name;
  }

  return order.shippingAddress?.name || "Customer";
}

function customerEmail(order: ShipmentOrder): string {
  if (
    order.user &&
    typeof order.user === "object" &&
    order.user.email
  ) {
    return order.user.email;
  }

  return "";
}

function statusClasses(status: ShipmentStatus): string {
  switch (status) {
    case "DELIVERED":
      return "bg-emerald-50 text-emerald-700";
    case "CANCELLED":
    case "RTO":
    case "EXCEPTION":
      return "bg-red-50 text-red-700";
    case "IN_TRANSIT":
    case "OUT_FOR_DELIVERY":
    case "PICKED_UP":
      return "bg-blue-50 text-blue-700";
    case "PICKUP_SCHEDULED":
      return "bg-violet-50 text-violet-700";
    case "READY_TO_SHIP":
      return "bg-teal-50 text-teal-700";
    default:
      return "bg-amber-50 text-amber-700";
  }
}

function orderStatusClasses(status: OrderStatus): string {
  switch (status) {
    case "DELIVERED":
      return "bg-emerald-50 text-emerald-700";
    case "SHIPPED":
      return "bg-blue-50 text-blue-700";
    case "CANCELLED":
      return "bg-red-50 text-red-700";
    default:
      return "bg-amber-50 text-amber-700";
  }
}

function StatusPill({ status }: { status: ShipmentStatus }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1.5 text-[9px] font-bold ${statusClasses(status)}`}
    >
      {SHIPMENT_STATUS_LABELS[status]}
    </span>
  );
}

function defaultShipment(): Shipment {
  return {
    provider: "MANUAL",
    status: "NOT_CREATED",
    courierName: "",
    awbCode: "",
    trackingUrl: "",
    shipmentId: "",
    pickupScheduledAt: null,
    events: [],
  };
}

export default function AdminShipmentsManager() {
  const [orders, setOrders] = useState<ShipmentOrder[]>([]);
  const [summary, setSummary] = useState<Summary>(EMPTY_SUMMARY);
  const [pagination, setPagination] =
    useState<Pagination>(EMPTY_PAGINATION);

  const [filter, setFilter] = useState<ShipmentFilter>("ALL");
  const [searchDraft, setSearchDraft] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [selectedOrder, setSelectedOrder] =
    useState<ShipmentOrder | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  const [courierName, setCourierName] = useState("");
  const [awbCode, setAwbCode] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");

  const [nextStatus, setNextStatus] =
    useState<ShipmentStatus | "">("");

  const [eventMessage, setEventMessage] = useState("");

  const loadShipments = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(pagination.page),
        limit: "10",
        status: filter,
      });

      if (appliedSearch) {
        params.set("search", appliedSearch);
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
          result.message || "Unable to load shipment records."
        );
      }

      setOrders(
        Array.isArray(result.orders) ? result.orders : []
      );
      setSummary(result.summary || EMPTY_SUMMARY);
      setPagination((current) => ({
        ...current,
        ...(result.pagination || {}),
      }));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load shipment records."
      );
    } finally {
      setLoading(false);
    }
  }, [pagination.page, filter, appliedSearch]);

  useEffect(() => {
    void loadShipments();
  }, [loadShipments]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setPagination((current) => ({
      ...current,
      page: 1,
    }));

    setAppliedSearch(searchDraft.trim());
  }

  function changeFilter(value: ShipmentFilter) {
    setFilter(value);
    setPagination((current) => ({
      ...current,
      page: 1,
    }));
    setNotice("");
  }

  function openShipment(order: ShipmentOrder) {
    const shipment = order.shipment || defaultShipment();

    setSelectedOrder({
      ...order,
      shipment,
    });

    setCourierName(shipment.courierName || "");
    setAwbCode(shipment.awbCode || "");
    setTrackingUrl(shipment.trackingUrl || "");
    setNextStatus("");
    setEventMessage("");
    setModalError("");
    setModalOpen(true);
  }

  function closeModal() {
    if (busy) return;

    setModalOpen(false);
    setSelectedOrder(null);
    setModalError("");
  }

  const availableStatuses = selectedOrder
    ? NEXT_SHIPMENT_STATUSES[
        selectedOrder.shipment.status
      ] || []
    : [];

  async function submitShipmentAction(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!selectedOrder || busy) return;

    setBusy(true);
    setModalError("");
    setNotice("");

    const isCreate =
      selectedOrder.shipment.status === "NOT_CREATED";

    const payload = isCreate
      ? {
          action: "create",
          courierName,
          awbCode,
          trackingUrl,
        }
      : {
          action: "update",
          status: nextStatus,
          message: eventMessage,
        };

    if (!isCreate && !nextStatus) {
      setModalError("Select the next shipment status.");
      setBusy(false);
      return;
    }

    try {
      const response = await fetch(
        `/api/admin/shipping/shipments/${selectedOrder._id}`,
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

      if (!response.ok || !result.success || !result.order) {
        throw new Error(
          result.message || "Unable to save shipment details."
        );
      }

      const savedOrder = {
        ...result.order,
        shipment: result.order.shipment || defaultShipment(),
      };

      setSelectedOrder(savedOrder);
      setCourierName(savedOrder.shipment.courierName || "");
      setAwbCode(savedOrder.shipment.awbCode || "");
      setTrackingUrl(savedOrder.shipment.trackingUrl || "");
      setNextStatus("");
      setEventMessage("");
      setNotice(
        result.message || "Shipment information saved."
      );

      await loadShipments();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : "Unable to save shipment details."
      );
    } finally {
      setBusy(false);
    }
  }

  const cards = [
    {
      label: "Awaiting shipment",
      value: summary.needsShipment,
      description: "Orders in processing",
      icon: Package,
      iconClass: "bg-amber-50 text-amber-700",
    },
    {
      label: "Active shipments",
      value: summary.activeShipments,
      description: "Pickup to delivery",
      icon: Truck,
      iconClass: "bg-blue-50 text-blue-700",
    },
    {
      label: "Delivered",
      value: summary.deliveredShipments,
      description: "Marked as delivered",
      icon: CheckCircle2,
      iconClass: "bg-emerald-50 text-emerald-700",
    },
  ];

  const currentPage = pagination.page;
  const totalPages = Math.max(1, pagination.totalPages);

  return (
    <main className="min-h-screen min-w-0 bg-[#F7F8F4] px-3 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1450px]">
        {/* Header */}
        <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#398878]">
              Workspace / Fulfillment
            </p>

            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#20392E] sm:text-3xl">
              Shipment Management
            </h1>

            <p className="mt-2 max-w-2xl text-xs leading-6 text-[#788478] sm:text-sm">
              Prepare orders, record courier details and maintain
              customer shipment updates.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadShipments()}
            disabled={loading}
            className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-xl border border-[#DFE8DC] bg-white px-4 py-2 text-xs font-semibold text-[#315B45] shadow-sm transition hover:border-[#398878] disabled:opacity-50 sm:self-auto"
          >
            <RefreshCw
              size={14}
              className={loading ? "animate-spin" : ""}
            />
            Refresh
          </button>
        </div>

        {/* Manual tracking notice */}
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-[#E7DDBA] bg-[#FFFAEA] p-4">
          <AlertTriangle
            size={18}
            className="mt-0.5 shrink-0 text-[#9B762E]"
          />

          <div>
            <p className="text-xs font-bold text-[#765B25]">
              Manual shipment updates
            </p>

            <p className="mt-1 text-[11px] leading-5 text-[#8A7548]">
              Shiprocket credentials are not configured yet. Courier,
              AWB and status details entered here are manual records,
              not live carrier updates.
            </p>
          </div>
        </div>

        {/* Summary cards */}
        <section className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {cards.map((card) => {
            const Icon = card.icon;

            return (
              <article
                key={card.label}
                className="rounded-2xl border border-[#E5EAE1] bg-white p-5 shadow-[0_3px_14px_rgba(35,61,42,0.035)]"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-[#829083]">
                      {card.label}
                    </p>

                    <p className="mt-3 text-2xl font-bold text-[#20392E]">
                      {card.value.toLocaleString("en-IN")}
                    </p>

                    <p className="mt-1 text-[10px] text-[#91A092]">
                      {card.description}
                    </p>
                  </div>

                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl ${card.iconClass}`}
                  >
                    <Icon size={20} />
                  </div>
                </div>
              </article>
            );
          })}
        </section>

        {notice && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
            {notice}
          </div>
        )}

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-xs text-red-700">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span className="flex-1">{error}</span>

            <button
              type="button"
              onClick={() => void loadShipments()}
              className="font-bold underline"
            >
              Retry
            </button>
          </div>
        )}

        {/* Filters */}
        <section className="mb-5 rounded-2xl border border-[#E5EAE1] bg-white p-4 shadow-sm">
          <form
            onSubmit={submitSearch}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <div className="relative min-w-0 flex-1">
              <Search
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#94A195]"
              />

              <input
                value={searchDraft}
                onChange={(event) =>
                  setSearchDraft(event.target.value)
                }
                placeholder="Search order ID, customer, email or phone..."
                className="min-h-11 w-full rounded-xl border border-[#E1E8DF] bg-[#FAFCF9] py-2.5 pl-10 pr-3 text-xs text-[#263B32] outline-none transition placeholder:text-[#9BA69A] focus:border-[#398878] focus:ring-4 focus:ring-[#398878]/10"
              />
            </div>

            <button
              type="submit"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#247744] px-5 text-xs font-semibold text-white transition hover:bg-[#1D6037]"
            >
              <Search size={14} />
              Search
            </button>
          </form>

          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {(
              [
                "ALL",
                "NEEDS_SHIPMENT",
                "ACTIVE",
                "DELIVERED",
              ] as ShipmentFilter[]
            ).map((item) => {
              const active = filter === item;

              const labels: Record<ShipmentFilter, string> = {
                ALL: "All eligible orders",
                NEEDS_SHIPMENT: "Needs shipment",
                ACTIVE: "Active shipments",
                DELIVERED: "Delivered",
              };

              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => changeFilter(item)}
                  aria-pressed={active}
                  className={`shrink-0 rounded-full px-3.5 py-2 text-[10px] font-bold transition ${
                    active
                      ? "bg-[#247744] text-white shadow-sm"
                      : "bg-[#F1F5EF] text-[#536557] hover:bg-[#E4EEE1]"
                  }`}
                >
                  {labels[item]}
                </button>
              );
            })}
          </div>
        </section>

        {/* Shipments table and mobile cards */}
        <section className="overflow-hidden rounded-2xl border border-[#E5EAE1] bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF0EA] px-4 py-4 sm:px-5">
            <div>
              <h2 className="text-sm font-bold text-[#20392E]">
                Shipment records
              </h2>

              <p className="mt-1 text-[10px] text-[#929D91]">
                {pagination.total.toLocaleString("en-IN")} matching
                orders
              </p>
            </div>

            <span className="rounded-full bg-[#F1F5EF] px-3 py-1.5 text-[9px] font-bold text-[#65806A]">
              {filter === "ALL"
                ? "All eligible orders"
                : filter === "NEEDS_SHIPMENT"
                  ? "Awaiting shipment"
                  : filter === "ACTIVE"
                    ? "Active shipments"
                    : "Delivered"}
            </span>
          </div>

          {loading ? (
            <div className="flex min-h-64 items-center justify-center gap-3 text-sm text-[#647568]">
              <Loader2 size={20} className="animate-spin" />
              Loading shipment records...
            </div>
          ) : orders.length === 0 ? (
            <div className="flex min-h-64 flex-col items-center justify-center px-5 text-center">
              <PackageCheck size={32} className="text-[#9EAD9E]" />

              <h3 className="mt-4 text-sm font-bold text-[#36513D]">
                No shipment records found
              </h3>

              <p className="mt-2 max-w-sm text-xs leading-5 text-[#89958B]">
                Orders will appear here once they reach Processing.
                Try another filter or refresh the list.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile cards */}
              <div className="divide-y divide-[#EDF0EA] md:hidden">
                {orders.map((order) => {
                  const shipment =
                    order.shipment || defaultShipment();

                  return (
                    <article key={order._id} className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#247744]">
                            Order #{shortId(order._id)}
                          </p>

                          <p className="mt-1 truncate text-xs font-semibold text-[#294333]">
                            {customerName(order)}
                          </p>

                          <p className="mt-1 truncate text-[10px] text-[#929D91]">
                            {customerEmail(order) ||
                              order.shippingAddress?.phone}
                          </p>
                        </div>

                        <span className="shrink-0 text-xs font-bold text-[#294333]">
                          {currency(order.total)}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        <StatusPill status={shipment.status} />

                        <span
                          className={`rounded-full px-2.5 py-1.5 text-[9px] font-bold ${orderStatusClasses(
                            order.orderStatus
                          )}`}
                        >
                          Order: {order.orderStatus}
                        </span>
                      </div>

                      <div className="mt-3 rounded-xl bg-[#F8FAF6] p-3">
                        <p className="text-[10px] text-[#879487]">
                          Courier
                        </p>

                        <p className="mt-1 text-xs font-semibold text-[#36513D]">
                          {shipment.courierName || "Not assigned"}
                        </p>

                        <p className="mt-2 text-[10px] text-[#879487]">
                          AWB / Tracking number
                        </p>

                        <p className="mt-1 break-all text-xs font-semibold text-[#36513D]">
                          {shipment.awbCode || "Not available"}
                        </p>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-3">
                        <span className="text-[10px] text-[#929D91]">
                          {formatDate(order.createdAt)}
                        </span>

                        <button
                          type="button"
                          onClick={() => openShipment(order)}
                          className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-[#247744] px-3 py-2 text-[10px] font-bold text-white transition hover:bg-[#1D6037]"
                        >
                          <Eye size={13} />
                          Manage shipment
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[1050px] text-left">
                  <thead className="bg-[#F8FAF6] text-[9px] font-bold uppercase tracking-wider text-[#89968A]">
                    <tr>
                      <th className="px-5 py-4">Order</th>
                      <th className="px-5 py-4">Customer</th>
                      <th className="px-5 py-4">Courier / AWB</th>
                      <th className="px-5 py-4">Shipment status</th>
                      <th className="px-5 py-4">Order status</th>
                      <th className="px-5 py-4">Amount</th>
                      <th className="px-5 py-4">Date</th>
                      <th className="px-5 py-4 text-right">Action</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-[#EDF0EA]">
                    {orders.map((order) => {
                      const shipment =
                        order.shipment || defaultShipment();

                      return (
                        <tr
                          key={order._id}
                          className="transition hover:bg-[#FAFCF8]"
                        >
                          <td className="px-5 py-4">
                            <p className="text-xs font-bold text-[#247744]">
                              #{shortId(order._id)}
                            </p>
                            <p className="mt-1 text-[9px] text-[#929D91]">
                              {order.items?.length || 0} item(s)
                            </p>
                          </td>

                          <td className="px-5 py-4">
                            <p className="max-w-[160px] truncate text-xs font-semibold text-[#294333]">
                              {customerName(order)}
                            </p>
                            <p className="mt-1 max-w-[170px] truncate text-[10px] text-[#929D91]">
                              {customerEmail(order) ||
                                order.shippingAddress?.phone}
                            </p>
                          </td>

                          <td className="px-5 py-4">
                            <p className="max-w-[145px] truncate text-xs font-semibold text-[#36513D]">
                              {shipment.courierName || "Not assigned"}
                            </p>
                            <p className="mt-1 max-w-[145px] truncate text-[10px] text-[#929D91]">
                              {shipment.awbCode || "No AWB"}
                            </p>
                            {shipment.provider === "MANUAL" &&
                              shipment.status !== "NOT_CREATED" && (
                                <span className="mt-1 inline-flex rounded-full bg-[#F1F4EF] px-2 py-0.5 text-[8px] font-bold text-[#718071]">
                                  MANUAL
                                </span>
                              )}
                          </td>

                          <td className="px-5 py-4">
                            <StatusPill status={shipment.status} />
                          </td>

                          <td className="px-5 py-4">
                            <span
                              className={`rounded-full px-2.5 py-1.5 text-[9px] font-bold ${orderStatusClasses(
                                order.orderStatus
                              )}`}
                            >
                              {order.orderStatus}
                            </span>
                          </td>

                          <td className="px-5 py-4 text-xs font-bold text-[#294333]">
                            {currency(order.total)}
                          </td>

                          <td className="whitespace-nowrap px-5 py-4 text-[10px] text-[#788478]">
                            {formatDate(order.createdAt)}
                          </td>

                          <td className="px-5 py-4 text-right">
                            <button
                              type="button"
                              onClick={() => openShipment(order)}
                              className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[#DFE8DC] px-3 py-2 text-[10px] font-bold text-[#247744] transition hover:bg-[#F0F5ED]"
                            >
                              <Eye size={13} />
                              Manage
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Pagination */}
          {!loading && orders.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EDF0EA] px-4 py-4 sm:px-5">
              <p className="text-[10px] text-[#89968A]">
                Page {currentPage} of {totalPages} · {pagination.total} orders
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
                  disabled={currentPage <= 1 || loading}
                  className="flex h-9 items-center gap-1 rounded-full border border-[#E1E8DF] px-3 text-[10px] font-semibold text-[#536557] hover:bg-[#F1F5EF] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft size={14} />
                  Previous
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setPagination((current) => ({
                      ...current,
                      page: Math.min(totalPages, current.page + 1),
                    }))
                  }
                  disabled={currentPage >= totalPages || loading}
                  className="flex h-9 items-center gap-1 rounded-full border border-[#E1E8DF] px-3 text-[10px] font-semibold text-[#536557] hover:bg-[#F1F5EF] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Shipment management modal */}
      {modalOpen && selectedOrder && (
        <div className="fixed inset-0 z-[130] flex items-end justify-center bg-[#173B2B]/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
          <button
            type="button"
            aria-label="Close shipment details"
            onClick={closeModal}
            className="absolute inset-0"
          />

          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="shipment-dialog-title"
            className="relative z-10 flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl bg-[#F9FBF7] shadow-2xl sm:rounded-2xl"
          >
            <header className="flex items-center justify-between border-b border-[#E6ECE2] bg-white px-4 py-4 sm:px-6">
              <div>
                <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#398878]">
                  Shipment workspace
                </p>

                <h2
                  id="shipment-dialog-title"
                  className="mt-1 text-base font-bold text-[#20392E]"
                >
                  Order #{shortId(selectedOrder._id)}
                </h2>
              </div>

              <button
                type="button"
                onClick={closeModal}
                disabled={busy}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E3E9DF] bg-white text-[#536557] hover:bg-[#F1F5EF] disabled:opacity-40"
              >
                <X size={17} />
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
              {/* Order and delivery details */}
              <div className="grid gap-3 sm:grid-cols-2">
                <section className="rounded-xl border border-[#E7ECE3] bg-white p-4">
                  <p className="text-[9px] font-bold uppercase tracking-wider text-[#89968A]">
                    Customer
                  </p>

                  <p className="mt-2 text-sm font-bold text-[#294333]">
                    {customerName(selectedOrder)}
                  </p>

                  {customerEmail(selectedOrder) && (
                    <p className="mt-1 break-all text-[10px] text-[#788478]">
                      {customerEmail(selectedOrder)}
                    </p>
                  )}

                  <p className="mt-2 flex items-center gap-2 text-[10px] text-[#788478]">
                    <Phone size={12} />
                    {selectedOrder.shippingAddress.phone}
                  </p>
                </section>

                <section className="rounded-xl border border-[#E7ECE3] bg-white p-4">
                  <p className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-wider text-[#89968A]">
                    <MapPin size={12} />
                    Delivery address
                  </p>

                  <p className="mt-2 text-xs font-bold text-[#294333]">
                    {selectedOrder.shippingAddress.name}
                  </p>

                  <p className="mt-1 text-[10px] leading-5 text-[#788478]">
                    {selectedOrder.shippingAddress.addressLine},{" "}
                    {selectedOrder.shippingAddress.city},{" "}
                    {selectedOrder.shippingAddress.state} -{" "}
                    {selectedOrder.shippingAddress.pincode}
                  </p>
                </section>
              </div>

              <section className="mt-3 rounded-xl border border-[#E7ECE3] bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[9px] font-bold uppercase tracking-wider text-[#89968A]">
                      Order summary
                    </p>

                    <p className="mt-1 text-xs text-[#788478]">
                      {selectedOrder.items?.length || 0} item(s) ·{" "}
                      {selectedOrder.paymentMethod} ·{" "}
                      {selectedOrder.paymentStatus}
                    </p>
                  </div>

                  <p className="text-base font-bold text-[#294333]">
                    {currency(selectedOrder.total)}
                  </p>
                </div>

                <div className="mt-3 space-y-2 border-t border-[#EDF0EA] pt-3">
                  {selectedOrder.items.map((item, index) => (
                    <div
                      key={`${item.name}-${index}`}
                      className="flex items-center justify-between gap-3 text-[11px]"
                    >
                      <span className="min-w-0 truncate text-[#718073]">
                        {item.name} × {item.quantity}
                      </span>

                      <span className="shrink-0 font-semibold text-[#36513D]">
                        {currency(item.price * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              {/* Shipment current status */}
              <section className="mt-4 rounded-xl border border-[#DCE8D8] bg-[#F0F6ED] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[9px] font-bold uppercase tracking-wider text-[#6C876F]">
                      Current shipment status
                    </p>

                    <div className="mt-2">
                      <StatusPill status={selectedOrder.shipment.status} />
                    </div>
                  </div>

                  <span className="rounded-full bg-white px-3 py-1.5 text-[9px] font-bold text-[#718071]">
                    {selectedOrder.shipment.provider === "SHIPROCKET"
                      ? "SHIPROCKET"
                      : "MANUAL RECORD"}
                  </span>
                </div>

                {selectedOrder.shipment.status !== "NOT_CREATED" && (
                  <div className="mt-4 grid gap-3 border-t border-[#DCE8D8] pt-4 sm:grid-cols-2">
                    <div>
                      <p className="text-[9px] text-[#829083]">
                        Courier
                      </p>
                      <p className="mt-1 text-xs font-bold text-[#36513D]">
                        {selectedOrder.shipment.courierName || "Not assigned"}
                      </p>
                    </div>

                    <div>
                      <p className="text-[9px] text-[#829083]">
                        AWB / tracking number
                      </p>
                      <p className="mt-1 break-all text-xs font-bold text-[#36513D]">
                        {selectedOrder.shipment.awbCode || "Not available"}
                      </p>
                    </div>

                    {selectedOrder.shipment.trackingUrl && (
                      <a
                        href={selectedOrder.shipment.trackingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 text-[10px] font-bold text-[#247744] hover:underline sm:col-span-2"
                      >
                        Open tracking page
                        <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                )}
              </section>

              {/* Shipment creation form */}
              {selectedOrder.shipment.status === "NOT_CREATED" ? (
                <form
                  onSubmit={submitShipmentAction}
                  className="mt-4 rounded-xl border border-[#E7ECE3] bg-white p-4"
                >
                  <div className="flex items-center gap-2">
                    <Plus size={16} className="text-[#347C4B]" />
                    <h3 className="text-xs font-bold text-[#294333]">
                      Record shipment details
                    </h3>
                  </div>

                  <p className="mt-1 text-[10px] leading-5 text-[#89958B]">
                    This records a manually arranged courier shipment.
                    It does not book a courier or generate an AWB.
                  </p>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="courier-name"
                        className="mb-1.5 block text-[10px] font-bold text-[#526B57]"
                      >
                        Courier name
                      </label>

                      <input
                        id="courier-name"
                        value={courierName}
                        onChange={(event) =>
                          setCourierName(event.target.value)
                        }
                        required
                        maxLength={100}
                        placeholder="e.g. Delhivery"
                        className="h-10 w-full rounded-lg border border-[#E1E9DE] bg-[#FBFCFA] px-3 text-xs text-[#36513D] outline-none focus:border-[#78A985]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="awb-code"
                        className="mb-1.5 block text-[10px] font-bold text-[#526B57]"
                      >
                        AWB / tracking number
                      </label>

                      <input
                        id="awb-code"
                        value={awbCode}
                        onChange={(event) =>
                          setAwbCode(event.target.value)
                        }
                        required
                        maxLength={100}
                        placeholder="Enter courier tracking number"
                        className="h-10 w-full rounded-lg border border-[#E1E9DE] bg-[#FBFCFA] px-3 text-xs text-[#36513D] outline-none focus:border-[#78A985]"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label
                        htmlFor="tracking-url"
                        className="mb-1.5 block text-[10px] font-bold text-[#526B57]"
                      >
                        Tracking URL
                        <span className="ml-1 font-normal text-[#9AA69A]">
                          (optional)
                        </span>
                      </label>

                      <input
                        id="tracking-url"
                        type="url"
                        value={trackingUrl}
                        onChange={(event) =>
                          setTrackingUrl(event.target.value)
                        }
                        maxLength={1000}
                        placeholder="https://courier-tracking.example/..."
                        className="h-10 w-full rounded-lg border border-[#E1E9DE] bg-[#FBFCFA] px-3 text-xs text-[#36513D] outline-none focus:border-[#78A985]"
                      />

                      <p className="mt-1 text-[9px] text-[#9AA69A]">
                        Use the official HTTPS tracking link supplied by the courier.
                      </p>
                    </div>
                  </div>

                  {modalError && (
                    <p className="mt-3 rounded-lg bg-[#FFF1F1] p-3 text-[11px] text-[#B54747]">
                      {modalError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="mt-4 inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#347C4B] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#28673D] disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Save size={14} />
                    )}
                    {busy ? "Saving..." : "Save shipment details"}
                  </button>
                </form>
              ) : (
                <form
                  onSubmit={submitShipmentAction}
                  className="mt-4 rounded-xl border border-[#E7ECE3] bg-white p-4"
                >
                  <h3 className="text-xs font-bold text-[#294333]">
                    Update shipment status
                  </h3>

                  <p className="mt-1 text-[10px] leading-5 text-[#89958B]">
                    Select the next valid status based on the shipment's
                    current status.
                  </p>

                  {availableStatuses.length > 0 ? (
                    <>
                      <div className="mt-4">
                        <label
                          htmlFor="next-shipment-status"
                          className="mb-1.5 block text-[10px] font-bold text-[#526B57]"
                        >
                          New shipment status
                        </label>

                        <select
                          id="next-shipment-status"
                          value={nextStatus}
                          onChange={(event) =>
                            setNextStatus(
                              event.target.value as ShipmentStatus | ""
                            )
                          }
                          required
                          className="h-10 w-full rounded-lg border border-[#E1E9DE] bg-[#FBFCFA] px-3 text-xs text-[#36513D] outline-none focus:border-[#78A985]"
                        >
                          <option value="">Select next status</option>

                          {availableStatuses.map((status) => (
                            <option key={status} value={status}>
                              {SHIPMENT_STATUS_LABELS[status]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="mt-3">
                        <label
                          htmlFor="shipment-message"
                          className="mb-1.5 block text-[10px] font-bold text-[#526B57]"
                        >
                          Update note
                          <span className="ml-1 font-normal text-[#9AA69A]">
                            (optional)
                          </span>
                        </label>

                        <textarea
                          id="shipment-message"
                          value={eventMessage}
                          onChange={(event) =>
                            setEventMessage(event.target.value.slice(0, 300))
                          }
                          rows={2}
                          placeholder="Add a customer-friendly shipment update..."
                          className="w-full resize-none rounded-lg border border-[#E1E9DE] bg-[#FBFCFA] p-3 text-xs text-[#36513D] outline-none focus:border-[#78A985]"
                        />
                      </div>

                      {modalError && (
                        <p className="mt-3 rounded-lg bg-[#FFF1F1] p-3 text-[11px] text-[#B54747]">
                          {modalError}
                        </p>
                      )}

                      <button
                        type="submit"
                        disabled={busy}
                        className="mt-4 inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#347C4B] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#28673D] disabled:opacity-50"
                      >
                        {busy ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Save size={14} />
                        )}
                        {busy ? "Updating..." : "Save status update"}
                      </button>
                    </>
                  ) : (
                    <div className="mt-4 rounded-lg bg-[#F5F7F3] p-3 text-[11px] leading-5 text-[#7C897C]">
                      No further status updates are available for this shipment.
                    </div>
                  )}
                </form>
              )}

              {/* Shipment event history */}
              <section className="mt-4 rounded-xl border border-[#E7ECE3] bg-white p-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-xs font-bold text-[#294333]">
                    Shipment event history
                  </h3>

                  <span className="text-[9px] text-[#929D91]">
                    {selectedOrder.shipment.events.length} event(s)
                  </span>
                </div>

                {selectedOrder.shipment.events.length === 0 ? (
                  <p className="mt-4 text-center text-[11px] text-[#89958B]">
                    No shipment events have been recorded.
                  </p>
                ) : (
                  <div className="mt-4 space-y-4">
                    {[...selectedOrder.shipment.events]
                      .reverse()
                      .map((event, index) => (
                        <div
                          key={`${event.status}-${event.occurredAt}-${index}`}
                          className="relative flex gap-3"
                        >
                          <div className="relative flex flex-col items-center">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EAF3E8] text-[#347C4B]">
                              {event.status === "DELIVERED" ? (
                                <CheckCircle2 size={14} />
                              ) : event.status === "PICKED_UP" ? (
                                <Truck size={14} />
                              ) : (
                                <Clock3 size={14} />
                              )}
                            </span>

                            {index !==
                              selectedOrder.shipment.events.length - 1 && (
                              <span className="mt-1 h-full w-px bg-[#E4EBE1]" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1 pb-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-[11px] font-bold text-[#36513D]">
                                {SHIPMENT_STATUS_LABELS[event.status]}
                              </p>

                              <span className="rounded-full bg-[#F1F4EF] px-2 py-0.5 text-[8px] font-bold text-[#718071]">
                                {event.source}
                              </span>
                            </div>

                            <p className="mt-1 break-words text-[10px] leading-5 text-[#788478]">
                              {event.message}
                            </p>

                            <p className="mt-1 text-[9px] text-[#9AA69A]">
                              {formatDate(event.occurredAt)}
                            </p>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </section>
            </div>

            <footer className="flex items-center justify-between gap-3 border-t border-[#E6ECE2] bg-white px-4 py-3 sm:px-6">
              <span className="text-[9px] text-[#929D91]">
                {selectedOrder.shipment.provider === "SHIPROCKET"
                  ? "Carrier-managed updates"
                  : "Manual updates only"}
              </span>

              <button
                type="button"
                onClick={closeModal}
                disabled={busy}
                className="h-9 rounded-lg border border-[#E1E9DE] px-4 text-[10px] font-bold text-[#6D7C6E] transition hover:bg-[#F7FAF5] disabled:opacity-50"
              >
                Close
              </button>
            </footer>
          </section>
        </div>
      )}
    </main>
  );
}
