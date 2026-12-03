
"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Search,
  RefreshCw,
  ShoppingBag,
  Eye,
  ChevronLeft,
  ChevronRight,
  X,
  Package,
  Truck,
  CheckCircle2,
  Clock3,
  AlertTriangle,
  MapPin,
  Phone,
  Mail,
  Loader2,
  Banknote,
  ArrowRight,
} from "lucide-react";

type OrderStatus =
  | "PLACED"
  | "CONFIRMED"
  | "PROCESSING"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED";

type OrderItem = {
  product?: string;
  name: string;
  image?: string;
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

type OrderCustomer = {
  _id?: string;
  name?: string;
  email?: string;
  phone?: string;
} | null;

type AdminOrder = {
  _id: string;
  user?: OrderCustomer | string;
  items: OrderItem[];
  shippingAddress: ShippingAddress;
  subtotal: number;
  shippingFee: number;
  total: number;
  paymentMethod: "COD" | "ONLINE";
  paymentStatus: "PENDING" | "PAID" | "FAILED";
  orderStatus: OrderStatus;
  createdAt?: string;
  updatedAt?: string;
};

type OrderSummary = {
  total: number;
  needsAction: number;
  processing: number;
  shipped: number;
  delivered: number;
  cancelled: number;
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
  orders?: AdminOrder[];
  order?: AdminOrder;
  pagination?: Pagination;
  summary?: OrderSummary;
};

type StatusFilter = "ALL" | OrderStatus;

const STATUSES: StatusFilter[] = [
  "ALL",
  "PLACED",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
];

const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  PLACED: "CONFIRMED",
  CONFIRMED: "PROCESSING",
  PROCESSING: "SHIPPED",
  SHIPPED: "DELIVERED",
};

const EMPTY_SUMMARY: OrderSummary = {
  total: 0,
  needsAction: 0,
  processing: 0,
  shipped: 0,
  delivered: 0,
  cancelled: 0,
};

const EMPTY_PAGINATION: Pagination = {
  page: 1,
  limit: 10,
  total: 0,
  totalPages: 0,
};

const currency = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);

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

function orderNumber(id: string) {
  return id.slice(-8).toUpperCase();
}

function statusLabel(status: string) {
  return status.toLowerCase().replaceAll("_", " ");
}

function statusStyle(status: OrderStatus) {
  switch (status) {
    case "DELIVERED":
      return "bg-emerald-50 text-emerald-700 ring-emerald-100";
    case "CANCELLED":
      return "bg-red-50 text-red-700 ring-red-100";
    case "SHIPPED":
      return "bg-blue-50 text-blue-700 ring-blue-100";
    case "PROCESSING":
      return "bg-violet-50 text-violet-700 ring-violet-100";
    case "CONFIRMED":
      return "bg-teal-50 text-teal-700 ring-teal-100";
    default:
      return "bg-amber-50 text-amber-700 ring-amber-100";
  }
}

function paymentStyle(status: string) {
  switch (status) {
    case "PAID":
      return "bg-emerald-50 text-emerald-700";
    case "FAILED":
      return "bg-red-50 text-red-700";
    default:
      return "bg-amber-50 text-amber-700";
  }
}

function customerName(order: AdminOrder) {
  if (
    order.user &&
    typeof order.user === "object" &&
    order.user.name
  ) {
    return order.user.name;
  }

  return order.shippingAddress?.name || "Customer";
}

function customerEmail(order: AdminOrder) {
  if (
    order.user &&
    typeof order.user === "object" &&
    order.user.email
  ) {
    return order.user.email;
  }

  return "";
}

function customerPhone(order: AdminOrder) {
  if (
    order.user &&
    typeof order.user === "object" &&
    order.user.phone
  ) {
    return order.user.phone;
  }

  return order.shippingAddress?.phone || "";
}

function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[9px] font-bold uppercase tracking-wide ring-1 ring-inset ${statusStyle(status)}`}
    >
      {statusLabel(status)}
    </span>
  );
}

export default function AdminOrdersManager() {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [summary, setSummary] =
    useState<OrderSummary>(EMPTY_SUMMARY);

  const [pagination, setPagination] =
    useState<Pagination>(EMPTY_PAGINATION);

  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [searchDraft, setSearchDraft] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [selectedOrder, setSelectedOrder] =
    useState<AdminOrder | null>(null);

  const [activeOrderId, setActiveOrderId] =
    useState<string | null>(null);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  const [busyId, setBusyId] = useState<string | null>(null);

  // --------------------------------
  // Fetch orders
  // --------------------------------

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(pagination.page),
        limit: "10",
        status,
      });

      if (appliedSearch) {
        params.set("search", appliedSearch);
      }

      const response = await fetch(
        `/api/admin/orders?${params.toString()}`,
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Unable to load orders."
        );
      }

      setOrders(
        Array.isArray(result.orders) ? result.orders : []
      );

      if (result.pagination) {
        setPagination((current) => ({
          ...current,
          ...result.pagination,
        }));
      }

      setSummary(result.summary || EMPTY_SUMMARY);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load orders."
      );
    } finally {
      setLoading(false);
    }
  }, [pagination.page, status, appliedSearch]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  // --------------------------------
  // Search and filters
  // --------------------------------

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setPagination((current) => ({
      ...current,
      page: 1,
    }));

    setAppliedSearch(searchDraft.trim());
  }

  function changeStatusFilter(nextStatus: StatusFilter) {
    setStatus(nextStatus);

    setPagination((current) => ({
      ...current,
      page: 1,
    }));

    setNotice("");
  }

  function clearFilters() {
    setSearchDraft("");
    setAppliedSearch("");
    setStatus("ALL");

    setPagination((current) => ({
      ...current,
      page: 1,
    }));
  }

  // --------------------------------
  // Order details
  // --------------------------------

  async function openOrder(orderId: string) {
    setActiveOrderId(orderId);
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError("");
    setSelectedOrder(null);

    try {
      const response = await fetch(
        `/api/admin/orders/${encodeURIComponent(orderId)}`,
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success || !result.order) {
        throw new Error(
          result.message || "Unable to load order details."
        );
      }

      setSelectedOrder(result.order);
    } catch (err) {
      setDetailError(
        err instanceof Error
          ? err.message
          : "Unable to load order details."
      );
    } finally {
      setDetailLoading(false);
    }
  }

  function closeDetails() {
    if (busyId || detailLoading) return;

    setDetailOpen(false);
    setSelectedOrder(null);
    setActiveOrderId(null);
    setDetailError("");
  }

  // --------------------------------
  // Update order
  // --------------------------------

  async function updateOrder(
    payload:
      | { orderStatus: OrderStatus }
      | { paymentStatus: "PAID" }
  ) {
    if (!selectedOrder || busyId) return;

    const id = selectedOrder._id;

    setBusyId(id);
    setDetailError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/orders/${encodeURIComponent(id)}`,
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
          result.message || "Unable to update this order."
        );
      }

      setSelectedOrder(result.order);

      setNotice(
        result.message || "Order updated successfully."
      );

      await loadOrders();
    } catch (err) {
      setDetailError(
        err instanceof Error
          ? err.message
          : "Unable to update this order."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function advanceOrder() {
    if (!selectedOrder) return;

    const next = NEXT_STATUS[selectedOrder.orderStatus];

    if (!next) return;

    await updateOrder({ orderStatus: next });
  }

  async function cancelOrder() {
    if (!selectedOrder) return;

    const confirmed = window.confirm(
      `Cancel order #${orderNumber(selectedOrder._id)}? Reserved stock will be returned to inventory.`
    );

    if (!confirmed) return;

    await updateOrder({
      orderStatus: "CANCELLED",
    });
  }

  async function markCodPaid() {
    if (!selectedOrder) return;

    const confirmed = window.confirm(
      "Confirm that the Cash on Delivery amount has actually been collected?"
    );

    if (!confirmed) return;

    await updateOrder({
      paymentStatus: "PAID",
    });
  }

  // --------------------------------
  // Derived values
  // --------------------------------

  const currentPage = pagination.page;
  const totalPages = Math.max(1, pagination.totalPages);

  const canCancel =
    selectedOrder !== null &&
    ["PLACED", "CONFIRMED", "PROCESSING"].includes(
      selectedOrder.orderStatus
    ) &&
    selectedOrder.paymentStatus !== "PAID";

  const canMarkCodPaid =
    selectedOrder?.paymentMethod === "COD" &&
    selectedOrder.orderStatus === "DELIVERED" &&
    selectedOrder.paymentStatus === "PENDING";

  const nextStatus = selectedOrder
    ? NEXT_STATUS[selectedOrder.orderStatus]
    : undefined;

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

            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#20392e] sm:text-3xl">
              Orders Management
            </h1>

            <p className="mt-1 text-xs text-[#788478] sm:text-sm">
              Manage customer purchases, fulfillment and COD collections.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadOrders()}
            disabled={loading}
            className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-full border border-[#dfe8dc] bg-white px-4 py-2 text-xs font-semibold text-[#315b45] shadow-sm transition hover:border-[#398878] disabled:opacity-50 sm:self-auto"
          >
            <RefreshCw
              size={14}
              className={loading ? "animate-spin" : ""}
            />
            Refresh orders
          </button>
        </div>

        {/* Summary cards */}
        <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {[
            {
              label: "All Orders",
              value: summary.total,
              detail: "Every order",
              icon: ShoppingBag,
              color: "text-[#247744]",
              bg: "bg-emerald-50",
            },
            {
              label: "Needs Action",
              value: summary.needsAction,
              detail: "Placed or confirmed",
              icon: Clock3,
              color: "text-amber-700",
              bg: "bg-amber-50",
            },
            {
              label: "Processing",
              value: summary.processing,
              detail: "Being prepared",
              icon: Package,
              color: "text-violet-700",
              bg: "bg-violet-50",
            },
            {
              label: "Shipped",
              value: summary.shipped,
              detail: "On the way",
              icon: Truck,
              color: "text-blue-700",
              bg: "bg-blue-50",
            },
            {
              label: "Delivered",
              value: summary.delivered,
              detail: "Successfully delivered",
              icon: CheckCircle2,
              color: "text-emerald-700",
              bg: "bg-green-50",
            },
            {
              label: "Cancelled",
              value: summary.cancelled,
              detail: "Cancelled orders",
              icon: AlertTriangle,
              color: "text-red-700",
              bg: "bg-red-50",
            },
          ].map((card) => {
            const Icon = card.icon;

            return (
              <article
                key={card.label}
                className="min-w-0 rounded-2xl border border-[#e7ece3] bg-white p-3.5 shadow-sm sm:p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold text-[#718071] sm:text-xs">
                    {card.label}
                  </span>

                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${card.bg} ${card.color}`}
                  >
                    <Icon size={16} />
                  </span>
                </div>

                <p className="mt-3 text-2xl font-bold tracking-tight text-[#20392e] sm:text-3xl">
                  {card.value.toLocaleString("en-IN")}
                </p>

                <p className="mt-1 text-[9px] text-[#98a397]">
                  {card.detail}
                </p>
              </article>
            );
          })}
        </section>

        {/* Search and filters */}
        <section className="mb-5 rounded-2xl border border-[#e7ece3] bg-white p-3.5 shadow-sm sm:p-4">
          <form
            onSubmit={handleSearch}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <div className="relative min-w-0 flex-1">
              <Search
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#94a195]"
              />

              <input
                value={searchDraft}
                onChange={(event) =>
                  setSearchDraft(event.target.value)
                }
                placeholder="Search order ID, customer, email or phone..."
                className="min-h-11 w-full rounded-xl border border-[#e1e8df] bg-[#fafcf9] py-2.5 pl-10 pr-3 text-xs text-[#263b32] outline-none transition placeholder:text-[#9ba69a] focus:border-[#398878] focus:ring-4 focus:ring-[#398878]/10"
              />
            </div>

            <button
              type="submit"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#247744] px-5 text-xs font-semibold text-white transition hover:bg-[#1d6037]"
            >
              <Search size={14} />
              Search orders
            </button>
          </form>

          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {STATUSES.map((item) => {
              const active = status === item;

              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => changeStatusFilter(item)}
                  aria-pressed={active}
                  className={`shrink-0 rounded-full px-3.5 py-2 text-[10px] font-bold capitalize transition ${
                    active
                      ? "bg-[#247744] text-white shadow-sm"
                      : "bg-[#f1f5ef] text-[#536557] hover:bg-[#e4eee1]"
                  }`}
                >
                  {item === "ALL"
                    ? "All orders"
                    : statusLabel(item)}
                </button>
              );
            })}
          </div>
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
              onClick={() => void loadOrders()}
              className="font-bold underline"
            >
              Retry
            </button>
          </div>
        )}

        {/* Orders catalogue */}
        <section className="overflow-hidden rounded-2xl border border-[#e7ece3] bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#edf0e9] px-4 py-4 sm:px-5">
            <div>
              <h2 className="text-sm font-bold text-[#20392e]">
                Order catalogue
              </h2>

              <p className="mt-1 text-[10px] text-[#929d91]">
                {pagination.total.toLocaleString("en-IN")} matching orders
              </p>
            </div>

            <span className="rounded-full bg-[#f1f5ef] px-3 py-1.5 text-[9px] font-bold text-[#65806a]">
              {status === "ALL"
                ? "All statuses"
                : statusLabel(status)}
            </span>
          </div>

          {loading ? (
            <div className="flex min-h-64 items-center justify-center gap-3 text-sm text-[#647568]">
              <Loader2 size={20} className="animate-spin" />
              Loading orders...
            </div>
          ) : orders.length === 0 ? (
            <div className="flex min-h-72 flex-col items-center justify-center px-5 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#eff4ec] text-[#247744]">
                <ShoppingBag size={25} />
              </div>

              <h3 className="mt-4 text-sm font-bold text-[#20392e]">
                No orders found
              </h3>

              <p className="mt-1 max-w-sm text-xs leading-5 text-[#89968a]">
                Try another search or status filter. New customer orders
                will appear here.
              </p>

              {(appliedSearch || status !== "ALL") && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-4 rounded-full bg-[#247744] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1d6037]"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile order cards */}
              <div className="space-y-3 p-3 sm:hidden">
                {orders.map((order) => (
                  <article
                    key={order._id}
                    className="rounded-xl border border-[#edf0e9] bg-[#fbfcfa] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[#247744]">
                        #{orderNumber(order._id)}
                      </p>

                      <StatusBadge status={order.orderStatus} />
                    </div>

                    <div className="mt-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#20392e]">
                          {customerName(order)}
                        </p>

                        <p className="mt-1 truncate text-[10px] text-[#89968a]">
                          {customerEmail(order) ||
                            customerPhone(order) ||
                            "Customer details"}
                        </p>
                      </div>

                      <p className="shrink-0 text-sm font-bold text-[#20392e]">
                        {currency(order.total)}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#edf0e9] pt-3">
                      <div>
                        <p className="text-[10px] text-[#89968a]">
                          {order.items?.length || 0} item(s) ·{" "}
                          {formatDate(order.createdAt)}
                        </p>

                        <span
                          className={`mt-1 inline-flex rounded-full px-2 py-1 text-[9px] font-bold ${paymentStyle(order.paymentStatus)}`}
                        >
                          {order.paymentMethod} · {order.paymentStatus}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => void openOrder(order._id)}
                        className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-[#247744] px-3 py-2 text-[10px] font-bold text-white hover:bg-[#1d6037]"
                      >
                        <Eye size={13} />
                        View details
                      </button>
                    </div>
                  </article>
                ))}
              </div>

              {/* Desktop orders table */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full min-w-[900px] text-left">
                  <thead className="bg-[#f8faf6] text-[9px] font-bold uppercase tracking-wider text-[#89968a]">
                    <tr>
                      <th className="px-5 py-4">Order</th>
                      <th className="px-5 py-4">Customer</th>
                      <th className="px-5 py-4">Items</th>
                      <th className="px-5 py-4">Amount</th>
                      <th className="px-5 py-4">Payment</th>
                      <th className="px-5 py-4">Status</th>
                      <th className="px-5 py-4">Date</th>
                      <th className="px-5 py-4 text-right">Action</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-[#edf0e9]">
                    {orders.map((order) => (
                      <tr
                        key={order._id}
                        className="transition hover:bg-[#fafcf8]"
                      >
                        <td className="px-5 py-4">
                          <p className="text-xs font-bold text-[#247744]">
                            #{orderNumber(order._id)}
                          </p>
                        </td>

                        <td className="px-5 py-4">
                          <p className="max-w-[170px] truncate text-xs font-semibold text-[#20392e]">
                            {customerName(order)}
                          </p>

                          <p className="mt-1 max-w-[170px] truncate text-[10px] text-[#929d91]">
                            {customerEmail(order) ||
                              customerPhone(order)}
                          </p>
                        </td>

                        <td className="px-5 py-4 text-xs text-[#536557]">
                          {order.items?.length || 0} item(s)
                        </td>

                        <td className="px-5 py-4 text-xs font-bold text-[#20392e]">
                          {currency(order.total)}
                        </td>

                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-[9px] font-bold ${paymentStyle(order.paymentStatus)}`}
                          >
                            {order.paymentMethod} · {order.paymentStatus}
                          </span>
                        </td>

                        <td className="px-5 py-4">
                          <StatusBadge status={order.orderStatus} />
                        </td>

                        <td className="whitespace-nowrap px-5 py-4 text-[10px] text-[#788478]">
                          {formatDate(order.createdAt)}
                        </td>

                        <td className="px-5 py-4 text-right">
                          <button
                            type="button"
                            onClick={() => void openOrder(order._id)}
                            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#dfe8dc] px-3 text-[10px] font-bold text-[#247744] transition hover:bg-[#f0f5ed]"
                          >
                            <Eye size={13} />
                            Details
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Pagination */}
          {!loading && orders.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#edf0e9] px-4 py-4 sm:px-5">
              <p className="text-[10px] text-[#89968a]">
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
                  className="flex h-9 items-center gap-1 rounded-full border border-[#e1e8df] px-3 text-[10px] font-semibold text-[#536557] hover:bg-[#f1f5ef] disabled:cursor-not-allowed disabled:opacity-40"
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
                  className="flex h-9 items-center gap-1 rounded-full border border-[#e1e8df] px-3 text-[10px] font-semibold text-[#536557] hover:bg-[#f1f5ef] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Order detail modal */}
      {detailOpen && (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-[#173b2b]/45 backdrop-blur-[2px] sm:items-center sm:p-4">
          <button
            type="button"
            aria-label="Close order details"
            onClick={closeDetails}
            className="absolute inset-0"
          />

          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-detail-title"
            className="relative z-10 flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl bg-[#f9fbf7] shadow-2xl sm:rounded-2xl"
          >
            {/* Modal header */}
            <header className="flex items-center justify-between border-b border-[#e6ece2] bg-white px-4 py-4 sm:px-6">
              <div>
                <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#398878]">
                  Order information
                </p>

                <h2
                  id="order-detail-title"
                  className="mt-1 text-base font-bold text-[#20392e]"
                >
                  {selectedOrder
                    ? `Order #${orderNumber(selectedOrder._id)}`
                    : "Order details"}
                </h2>
              </div>

              <button
                type="button"
                onClick={closeDetails}
                aria-label="Close"
                disabled={Boolean(busyId) || detailLoading}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#e3e9df] bg-white text-[#536557] hover:bg-[#f1f5ef] disabled:opacity-40"
              >
                <X size={17} />
              </button>
            </header>

            {/* Modal content */}
            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
              {detailLoading ? (
                <div className="flex min-h-64 items-center justify-center gap-3 text-sm text-[#647568]">
                  <Loader2 size={20} className="animate-spin" />
                  Loading order details...
                </div>
              ) : detailError && !selectedOrder ? (
                <div className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
                  <p>{detailError}</p>

                  <button
                    type="button"
                    onClick={() => {
                      if (activeOrderId) {
                        void openOrder(activeOrderId);
                      }
                    }}
                    className="mt-3 font-bold underline"
                  >
                    Retry loading order
                  </button>
                </div>
              ) : selectedOrder ? (
                <div className="space-y-4">
                  {detailError && (
                    <div className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-xs text-red-700">
                      {detailError}
                    </div>
                  )}

                  {/* Order overview */}
                  <div className="rounded-2xl border border-[#e7ece3] bg-white p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-[10px] text-[#89968a]">
                          Order placed
                        </p>

                        <p className="mt-1 text-xs font-semibold text-[#20392e]">
                          {formatDate(selectedOrder.createdAt)}
                        </p>
                      </div>

                      <StatusBadge status={selectedOrder.orderStatus} />
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#edf0e9] pt-4 sm:grid-cols-3">
                      <div>
                        <p className="text-[9px] uppercase tracking-wide text-[#929d91]">
                          Total amount
                        </p>

                        <p className="mt-1 text-lg font-bold text-[#20392e]">
                          {currency(selectedOrder.total)}
                        </p>
                      </div>

                      <div>
                        <p className="text-[9px] uppercase tracking-wide text-[#929d91]">
                          Payment method
                        </p>

                        <p className="mt-1 text-xs font-bold text-[#20392e]">
                          {selectedOrder.paymentMethod}
                        </p>
                      </div>

                      <div className="col-span-2 sm:col-span-1">
                        <p className="text-[9px] uppercase tracking-wide text-[#929d91]">
                          Payment status
                        </p>

                        <span
                          className={`mt-1 inline-flex rounded-full px-2.5 py-1 text-[9px] font-bold ${paymentStyle(selectedOrder.paymentStatus)}`}
                        >
                          {selectedOrder.paymentStatus}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Customer and address */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <section className="rounded-2xl border border-[#e7ece3] bg-white p-4">
                      <h3 className="text-xs font-bold text-[#20392e]">
                        Customer
                      </h3>

                      <p className="mt-3 text-sm font-semibold text-[#315b45]">
                        {customerName(selectedOrder)}
                      </p>

                      {customerEmail(selectedOrder) && (
                        <p className="mt-2 flex items-center gap-2 break-all text-[10px] text-[#788478]">
                          <Mail size={13} className="shrink-0" />
                          {customerEmail(selectedOrder)}
                        </p>
                      )}

                      {customerPhone(selectedOrder) && (
                        <p className="mt-2 flex items-center gap-2 text-[10px] text-[#788478]">
                          <Phone size={13} className="shrink-0" />
                          {customerPhone(selectedOrder)}
                        </p>
                      )}
                    </section>

                    <section className="rounded-2xl border border-[#e7ece3] bg-white p-4">
                      <h3 className="flex items-center gap-2 text-xs font-bold text-[#20392e]">
                        <MapPin size={14} className="text-[#398878]" />
                        Shipping address
                      </h3>

                      <p className="mt-3 text-xs font-semibold text-[#315b45]">
                        {selectedOrder.shippingAddress?.name}
                      </p>

                      <p className="mt-1 text-[10px] leading-5 text-[#788478]">
                        {selectedOrder.shippingAddress?.addressLine}
                        <br />
                        {selectedOrder.shippingAddress?.city},{" "}
                        {selectedOrder.shippingAddress?.state}
                        <br />
                        PIN: {selectedOrder.shippingAddress?.pincode}
                      </p>
                    </section>
                  </div>

                  {/* Items */}
                  <section className="overflow-hidden rounded-2xl border border-[#e7ece3] bg-white">
                    <div className="border-b border-[#edf0e9] px-4 py-3">
                      <h3 className="text-xs font-bold text-[#20392e]">
                        Ordered items ({selectedOrder.items?.length || 0})
                      </h3>
                    </div>

                    <div className="divide-y divide-[#edf0e9] px-4">
                      {(selectedOrder.items || []).map((item, index) => (
                        <div
                          key={`${item.product || item.name}-${index}`}
                          className="flex items-center justify-between gap-3 py-3"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[#20392e]">
                              {item.name}
                            </p>

                            <p className="mt-1 text-[10px] text-[#89968a]">
                              {item.quantity} × {currency(item.price)}
                            </p>
                          </div>

                          <p className="shrink-0 text-xs font-bold text-[#315b45]">
                            {currency(item.quantity * item.price)}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2 border-t border-[#edf0e9] bg-[#fafcf9] px-4 py-4">
                      <div className="flex justify-between text-[11px] text-[#788478]">
                        <span>Subtotal</span>
                        <span>{currency(selectedOrder.subtotal)}</span>
                      </div>

                      <div className="flex justify-between text-[11px] text-[#788478]">
                        <span>Shipping</span>
                        <span>
                          {selectedOrder.shippingFee === 0
                            ? "FREE"
                            : currency(selectedOrder.shippingFee)}
                        </span>
                      </div>

                      <div className="flex justify-between border-t border-[#e7ece3] pt-2 text-sm font-bold text-[#20392e]">
                        <span>Total</span>
                        <span>{currency(selectedOrder.total)}</span>
                      </div>
                    </div>
                  </section>

                  {/* Fulfillment timeline */}
                  <section className="rounded-2xl border border-[#e7ece3] bg-white p-4">
                    <h3 className="text-xs font-bold text-[#20392e]">
                      Fulfillment progress
                    </h3>

                    {selectedOrder.orderStatus === "CANCELLED" ? (
                      <p className="mt-3 rounded-xl bg-red-50 px-3 py-2.5 text-xs font-semibold text-red-700">
                        This order has been cancelled.
                      </p>
                    ) : (
                      <div className="mt-4 grid grid-cols-5 gap-1">
                        {(
                          [
                            "PLACED",
                            "CONFIRMED",
                            "PROCESSING",
                            "SHIPPED",
                            "DELIVERED",
                          ] as OrderStatus[]
                        ).map((step, index) => {
                          const currentIndex = [
                            "PLACED",
                            "CONFIRMED",
                            "PROCESSING",
                            "SHIPPED",
                            "DELIVERED",
                          ].indexOf(selectedOrder.orderStatus);

                          const complete = index <= currentIndex;

                          return (
                            <div key={step} className="min-w-0 text-center">
                              <div
                                className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full ${
                                  complete
                                    ? "bg-[#247744] text-white"
                                    : "bg-[#edf1ea] text-[#a5b0a4]"
                                }`}
                              >
                                {complete ? (
                                  <CheckCircle2 size={14} />
                                ) : (
                                  <span className="text-[9px] font-bold">
                                    {index + 1}
                                  </span>
                                )}
                              </div>

                              <p className="mt-2 break-words text-[8px] font-semibold uppercase text-[#788478] sm:text-[9px]">
                                {step}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* Order actions */}
                  <section className="rounded-2xl border border-[#dfe9dc] bg-[#f0f6ed] p-4">
                    <h3 className="text-xs font-bold text-[#20392e]">
                      Order actions
                    </h3>

                    <p className="mt-1 text-[10px] leading-5 text-[#788478]">
                      Status updates follow the order workflow. Delivered and
                      cancelled orders are locked from further fulfillment
                      changes.
                    </p>

                    <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                      {nextStatus && (
                        <button
                          type="button"
                          onClick={() => void advanceOrder()}
                          disabled={busyId === selectedOrder._id}
                          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#247744] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#1d6037] disabled:opacity-50"
                        >
                          {busyId === selectedOrder._id ? (
                            <Loader2
                              size={14}
                              className="animate-spin"
                            />
                          ) : (
                            <ArrowRight size={14} />
                          )}

                          Move to {statusLabel(nextStatus)}
                        </button>
                      )}

                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => void cancelOrder()}
                          disabled={busyId === selectedOrder._id}
                          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-xs font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                        >
                          <X size={14} />
                          Cancel order
                        </button>
                      )}

                      {canMarkCodPaid && (
                        <button
                          type="button"
                          onClick={() => void markCodPaid()}
                          disabled={busyId === selectedOrder._id}
                          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50"
                        >
                          <Banknote size={15} />
                          Confirm COD collected
                        </button>
                      )}
                    </div>

                    {selectedOrder.paymentMethod === "ONLINE" && (
                      <p className="mt-3 text-[10px] leading-5 text-[#788478]">
                        Online payment actions are not enabled because the
                        current checkout only supports Cash on Delivery.
                      </p>
                    )}

                    {selectedOrder.orderStatus === "DELIVERED" &&
                      selectedOrder.paymentMethod === "COD" &&
                      selectedOrder.paymentStatus === "PENDING" && (
                        <p className="mt-3 text-[10px] leading-5 text-amber-700">
                          Confirm payment only after the COD amount has
                          actually been collected.
                        </p>
                      )}
                  </section>
                </div>
              ) : null}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
