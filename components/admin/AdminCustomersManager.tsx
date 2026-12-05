
"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Search,
  Users,
  UserCheck,
  UserX,
  IndianRupee,
  Eye,
  Ban,
  CheckCircle2,
  X,
  ChevronLeft,
  ChevronRight,
  ShoppingBag,
  CalendarDays,
  MapPin,
  Phone,
  Mail,
  Clock3,
  RefreshCw,
  ShieldAlert,
  Loader2,
} from "lucide-react";

type CustomerStats = {
  totalOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  totalSpent: number;
  lastOrderAt: string | null;
};

type Customer = {
  _id: string;
  name: string;
  email: string;
  phone: string;
  isBlocked: boolean;
  blockedAt: string | null;
  blockedReason: string;
  createdAt: string;
  stats: CustomerStats;
};

type CustomerSummary = {
  totalCustomers: number;
  activeCustomers: number;
  blockedCustomers: number;
  newThisMonth: number;
  repeatCustomers: number;
  totalSpent: number;
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

type CustomerAddress = {
  name: string;
  phone: string;
  addressLine: string;
  city: string;
  state: string;
  pincode: string;
};

type CustomerOrder = {
  _id: string;
  items: {
    name: string;
    image: string;
    quantity: number;
    price: number;
  }[];
  subtotal: number;
  shippingFee: number;
  total: number;
  paymentMethod: "COD" | "ONLINE";
  paymentStatus: "PENDING" | "PAID" | "FAILED";
  orderStatus:
    | "PLACED"
    | "CONFIRMED"
    | "PROCESSING"
    | "SHIPPED"
    | "DELIVERED"
    | "CANCELLED";
  createdAt: string;
};

type CustomerDetails = {
  customer: Omit<Customer, "stats"> & {
    addresses: CustomerAddress[];
    updatedAt: string;
  };
  stats: {
    totalOrders: number;
    pendingOrders: number;
    deliveredOrders: number;
    cancelledOrders: number;
    totalSpent: number;
    lastOrderAt: string | null;
  };
  orders: CustomerOrder[];
};

const EMPTY_SUMMARY: CustomerSummary = {
  totalCustomers: 0,
  activeCustomers: 0,
  blockedCustomers: 0,
  newThisMonth: 0,
  repeatCustomers: 0,
  totalSpent: 0,
};

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value || 0);
}

function formatDate(value?: string | null): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function shortId(value: string): string {
  return value.slice(-8).toUpperCase();
}

function getStatusClasses(status: string): string {
  switch (status) {
    case "DELIVERED":
    case "PAID":
      return "bg-[#E8F5E9] text-[#267344]";

    case "CANCELLED":
    case "FAILED":
      return "bg-[#FDECEC] text-[#B54747]";

    case "SHIPPED":
    case "PROCESSING":
      return "bg-[#EAF1FB] text-[#426A9C]";

    default:
      return "bg-[#FFF4DF] text-[#987029]";
  }
}

export default function AdminCustomersManager() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [summary, setSummary] =
    useState<CustomerSummary>(EMPTY_SUMMARY);

  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0,
  });

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "blocked">(
    "all"
  );

  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [details, setDetails] = useState<CustomerDetails | null>(null);

  const [actionCustomer, setActionCustomer] =
    useState<Customer | null>(null);
  const [blockReason, setBlockReason] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setLoadError("");

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
        search,
        status,
      });

      const response = await fetch(
        `/api/admin/customers?${params.toString()}`,
        {
          method: "GET",
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Could not load customers.");
      }

      setCustomers(
        Array.isArray(data.customers) ? data.customers : []
      );
      setSummary(data.summary || EMPTY_SUMMARY);
      setPagination(
        data.pagination || {
          page: 1,
          limit: 10,
          total: 0,
          totalPages: 0,
        }
      );
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : "Something went wrong while loading customers."
      );
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => {
    let cancelled = false;

    queueMicrotask(() => {
      if (!cancelled) {
        void loadCustomers();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [loadCustomers]);

  async function openCustomer(customerId: string) {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError("");
    setDetails(null);

    try {
      const response = await fetch(
        `/api/admin/customers/${customerId}`,
        {
          method: "GET",
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Could not load customer.");
      }

      setDetails({
        customer: data.customer,
        stats: data.stats,
        orders: data.orders || [],
      });
    } catch (error) {
      setDetailError(
        error instanceof Error
          ? error.message
          : "Could not load customer details."
      );
    } finally {
      setDetailLoading(false);
    }
  }

  function askStatusChange(customer: Customer) {
    setActionCustomer(customer);
    setBlockReason("");
    setActionError("");
  }

  async function updateCustomerStatus() {
    if (!actionCustomer) return;

    setActionLoading(true);
    setActionError("");

    const customerId = actionCustomer._id;
    const shouldBlock = !actionCustomer.isBlocked;

    try {
      const response = await fetch(
        `/api/admin/customers/${customerId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: shouldBlock ? "block" : "unblock",
            reason: blockReason,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Could not update customer status."
        );
      }

      await loadCustomers();

      setDetails((current) => {
        if (!current || current.customer._id !== customerId) {
          return current;
        }

        return {
          ...current,
          customer: {
            ...current.customer,
            isBlocked: data.customer.isBlocked,
            blockedAt: data.customer.blockedAt,
            blockedReason: data.customer.blockedReason,
          },
        };
      });

      setActionCustomer(null);
      setBlockReason("");
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Could not update customer status."
      );
    } finally {
      setActionLoading(false);
    }
  }

  const summaryCards = [
    {
      label: "Total customers",
      value: summary.totalCustomers.toLocaleString("en-IN"),
      detail: `${summary.newThisMonth} joined this month`,
      icon: Users,
    },
    {
      label: "Active customers",
      value: summary.activeCustomers.toLocaleString("en-IN"),
      detail: "Accounts with access",
      icon: UserCheck,
    },
    {
      label: "Blocked customers",
      value: summary.blockedCustomers.toLocaleString("en-IN"),
      detail: "Accounts restricted",
      icon: UserX,
    },
    {
      label: "Paid customer spend",
      value: formatCurrency(summary.totalSpent),
      detail: `${summary.repeatCustomers} repeat customers`,
      icon: IndianRupee,
    },
  ];

  return (
    <main className="min-h-screen bg-[#F7F8F4] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1500px]">
        {/* Page heading */}
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.22em] text-[#71917A]">
              Store operations
            </p>

            <h1 className="text-2xl font-bold tracking-tight text-[#20392E] sm:text-3xl">
              Customer Management
            </h1>

            <p className="mt-2 max-w-xl text-sm leading-6 text-[#78877B]">
              Manage customer accounts, monitor purchase activity and
              review customer history.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadCustomers()}
            disabled={loading}
            className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-xl border border-[#DCE7D9] bg-white px-4 text-xs font-semibold text-[#385C43] shadow-sm transition hover:bg-[#F0F6ED] disabled:cursor-not-allowed disabled:opacity-60 sm:self-auto"
          >
            <RefreshCw
              size={15}
              className={loading ? "animate-spin" : ""}
            />
            Refresh
          </button>
        </div>

        {/* Summary cards */}
        <div className="mb-7 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {summaryCards.map((card) => {
            const Icon = card.icon;

            return (
              <div
                key={card.label}
                className="rounded-2xl border border-[#E5EAE1] bg-white p-5 shadow-[0_3px_14px_rgba(35,61,42,0.035)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-[#829083]">
                      {card.label}
                    </p>

                    <p className="mt-3 text-2xl font-bold tracking-tight text-[#20392E]">
                      {card.value}
                    </p>

                    <p className="mt-1.5 text-[11px] text-[#91A092]">
                      {card.detail}
                    </p>
                  </div>

                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EDF5EA] text-[#398052]">
                    <Icon size={19} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Customer list */}
        <section className="overflow-hidden rounded-2xl border border-[#E5EAE1] bg-white shadow-[0_3px_14px_rgba(35,61,42,0.035)]">
          <div className="border-b border-[#EDF0EA] p-4 sm:p-5">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <div>
                <h2 className="text-base font-bold text-[#294333]">
                  All customers
                </h2>
                <p className="mt-1 text-xs text-[#89958B]">
                  {pagination.total.toLocaleString("en-IN")} matching
                  customer accounts
                </p>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row">
                <div className="relative min-w-0 sm:w-[280px]">
                  <Search
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#91A093]"
                  />

                  <input
                    type="search"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setPage(1);
                    }}
                    placeholder="Search name, email or phone"
                    className="h-10 w-full rounded-xl border border-[#E1E9DE] bg-[#FBFCFA] pl-9 pr-3 text-xs text-[#294333] outline-none transition placeholder:text-[#A0AA9F] focus:border-[#78A985] focus:ring-2 focus:ring-[#78A985]/10"
                  />
                </div>

                <div className="flex rounded-xl border border-[#E1E9DE] bg-[#FBFCFA] p-1">
                  {(["all", "active", "blocked"] as const).map(
                    (item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => {
                          setStatus(item);
                          setPage(1);
                        }}
                        className={`rounded-lg px-3 py-2 text-[11px] font-semibold capitalize transition ${
                          status === item
                            ? "bg-[#347C4B] text-white shadow-sm"
                            : "text-[#748477] hover:bg-[#EDF4EA]"
                        }`}
                      >
                        {item}
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>
          </div>

          {loadError && (
            <div className="m-4 flex items-start gap-2 rounded-xl border border-[#F1D7D7] bg-[#FFF5F5] p-4 text-sm text-[#A94444]">
              <ShieldAlert size={17} className="mt-0.5 shrink-0" />
              <span>{loadError}</span>
            </div>
          )}

          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[900px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#EDF0EA] bg-[#FBFCFA]">
                  <th className="px-5 py-4 text-[10px] font-bold uppercase tracking-wider text-[#879487]">
                    Customer
                  </th>
                  <th className="px-4 py-4 text-[10px] font-bold uppercase tracking-wider text-[#879487]">
                    Joined
                  </th>
                  <th className="px-4 py-4 text-[10px] font-bold uppercase tracking-wider text-[#879487]">
                    Orders
                  </th>
                  <th className="px-4 py-4 text-[10px] font-bold uppercase tracking-wider text-[#879487]">
                    Paid spend
                  </th>
                  <th className="px-4 py-4 text-[10px] font-bold uppercase tracking-wider text-[#879487]">
                    Account status
                  </th>
                  <th className="px-5 py-4 text-right text-[10px] font-bold uppercase tracking-wider text-[#879487]">
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#F0F2ED]">
                {loading && customers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-5 py-16 text-center text-sm text-[#879487]"
                    >
                      <Loader2
                        size={22}
                        className="mx-auto mb-2 animate-spin text-[#43865A]"
                      />
                      Loading customers...
                    </td>
                  </tr>
                ) : customers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-5 py-16 text-center text-sm text-[#879487]"
                    >
                      No customers found.
                    </td>
                  </tr>
                ) : (
                  customers.map((customer) => (
                    <tr
                      key={customer._id}
                      className="transition hover:bg-[#FBFCFA]"
                    >
                      <td className="px-5 py-4">
                        <button
                          type="button"
                          onClick={() =>
                            void openCustomer(customer._id)
                          }
                          className="flex items-center gap-3 text-left"
                        >
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EAF3E8] text-sm font-bold text-[#397B4D]">
                            {customer.name
                              .split(/\s+/)
                              .slice(0, 2)
                              .map((part) => part[0]?.toUpperCase())
                              .join("") || "C"}
                          </span>

                          <span className="min-w-0">
                            <span className="block max-w-[200px] truncate text-xs font-bold text-[#294333] hover:text-[#347C4B]">
                              {customer.name}
                            </span>
                            <span className="mt-1 block max-w-[220px] truncate text-[11px] text-[#8A978B]">
                              {customer.email}
                            </span>
                          </span>
                        </button>
                      </td>

                      <td className="px-4 py-4 text-xs text-[#718073]">
                        {formatDate(customer.createdAt)}
                      </td>

                      <td className="px-4 py-4 text-xs font-semibold text-[#405C47]">
                        {customer.stats.totalOrders}
                      </td>

                      <td className="px-4 py-4 text-xs font-semibold text-[#294333]">
                        {formatCurrency(customer.stats.totalSpent)}
                      </td>

                      <td className="px-4 py-4">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[10px] font-bold ${
                            customer.isBlocked
                              ? "bg-[#FDECEC] text-[#B54747]"
                              : "bg-[#EAF5EA] text-[#327A49]"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              customer.isBlocked
                                ? "bg-[#C75D5D]"
                                : "bg-[#42955B]"
                            }`}
                          />
                          {customer.isBlocked ? "Blocked" : "Active"}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void openCustomer(customer._id)
                            }
                            title="View customer details"
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#DFE9DC] text-[#55765C] transition hover:bg-[#EFF6EC]"
                          >
                            <Eye size={15} />
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              askStatusChange(customer)
                            }
                            title={
                              customer.isBlocked
                                ? "Unblock customer"
                                : "Block customer"
                            }
                            className={`flex h-8 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[10px] font-bold transition ${
                              customer.isBlocked
                                ? "bg-[#EAF5EA] text-[#327A49] hover:bg-[#DDF0DD]"
                                : "bg-[#FFF0EF] text-[#B24C4C] hover:bg-[#FCE2E0]"
                            }`}
                          >
                            {customer.isBlocked ? (
                              <CheckCircle2 size={13} />
                            ) : (
                              <Ban size={13} />
                            )}
                            {customer.isBlocked ? "Unblock" : "Block"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile customer cards */}
          <div className="divide-y divide-[#EDF0EA] md:hidden">
            {loading && customers.length === 0 ? (
              <div className="px-5 py-14 text-center text-sm text-[#879487]">
                <Loader2
                  size={22}
                  className="mx-auto mb-2 animate-spin text-[#43865A]"
                />
                Loading customers...
              </div>
            ) : customers.length === 0 ? (
              <div className="px-5 py-14 text-center text-sm text-[#879487]">
                No customers found.
              </div>
            ) : (
              customers.map((customer) => (
                <div key={customer._id} className="p-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EAF3E8] text-sm font-bold text-[#397B4D]">
                      {customer.name
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((part) => part[0]?.toUpperCase())
                        .join("") || "C"}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-[#294333]">
                        {customer.name}
                      </p>
                      <p className="mt-1 truncate text-[11px] text-[#8A978B]">
                        {customer.email}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-1 text-[9px] font-bold ${
                            customer.isBlocked
                              ? "bg-[#FDECEC] text-[#B54747]"
                              : "bg-[#EAF5EA] text-[#327A49]"
                          }`}
                        >
                          {customer.isBlocked ? "Blocked" : "Active"}
                        </span>

                        <span className="text-[10px] text-[#879487]">
                          Joined {formatDate(customer.createdAt)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#F8FAF6] p-3">
                    <div>
                      <p className="text-[10px] text-[#8B988C]">Orders</p>
                      <p className="mt-1 text-sm font-bold text-[#294333]">
                        {customer.stats.totalOrders}
                      </p>
                    </div>

                    <div>
                      <p className="text-[10px] text-[#8B988C]">
                        Paid spend
                      </p>
                      <p className="mt-1 text-sm font-bold text-[#294333]">
                        {formatCurrency(customer.stats.totalSpent)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => void openCustomer(customer._id)}
                      className="flex h-9 flex-1 items-center justify-center gap-2 rounded-lg border border-[#DFE9DC] text-[11px] font-bold text-[#55765C]"
                    >
                      <Eye size={14} />
                      Details
                    </button>

                    <button
                      type="button"
                      onClick={() => askStatusChange(customer)}
                      className={`flex h-9 flex-1 items-center justify-center gap-2 rounded-lg text-[11px] font-bold ${
                        customer.isBlocked
                          ? "bg-[#EAF5EA] text-[#327A49]"
                          : "bg-[#FFF0EF] text-[#B24C4C]"
                      }`}
                    >
                      {customer.isBlocked ? (
                        <CheckCircle2 size={14} />
                      ) : (
                        <Ban size={14} />
                      )}
                      {customer.isBlocked ? "Unblock" : "Block"}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Pagination */}
          <div className="flex flex-col gap-3 border-t border-[#EDF0EA] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-[11px] text-[#89958B]">
              Showing{" "}
              {pagination.total === 0
                ? 0
                : (page - 1) * pagination.limit + 1}
              {"–"}
              {Math.min(page * pagination.limit, pagination.total)} of{" "}
              {pagination.total} customers
            </p>

            <div className="flex items-center gap-2 self-end sm:self-auto">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => current - 1)}
                className="flex h-9 items-center gap-1 rounded-lg border border-[#E1E9DE] px-3 text-[11px] font-semibold text-[#55765C] transition hover:bg-[#F1F6EE] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft size={14} />
                Previous
              </button>

              <span className="px-2 text-[11px] font-semibold text-[#708071]">
                {page} / {Math.max(1, pagination.totalPages)}
              </span>

              <button
                type="button"
                disabled={
                  page >= pagination.totalPages || loading
                }
                onClick={() => setPage((current) => current + 1)}
                className="flex h-9 items-center gap-1 rounded-lg border border-[#E1E9DE] px-3 text-[11px] font-semibold text-[#55765C] transition hover:bg-[#F1F6EE] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Customer detail modal */}
      {detailOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#14271D]/50 p-3 backdrop-blur-[3px] sm:p-6">
          <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-[#F8FAF6] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E6ECE2] bg-white px-5 py-4 sm:px-6">
              <div>
                <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#7C987F]">
                  Customer profile
                </p>
                <h2 className="mt-1 text-lg font-bold text-[#294333]">
                  Customer details
                </h2>
              </div>

              <button
                type="button"
                onClick={() => {
                  setDetailOpen(false);
                  setDetails(null);
                  setDetailError("");
                }}
                aria-label="Close customer details"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E1E9DE] bg-white text-[#627565] hover:bg-[#EDF4EA]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="overflow-y-auto p-4 sm:p-6">
              {detailLoading ? (
                <div className="py-20 text-center text-sm text-[#829083]">
                  <Loader2
                    size={25}
                    className="mx-auto mb-3 animate-spin text-[#43865A]"
                  />
                  Loading customer profile...
                </div>
              ) : detailError ? (
                <div className="rounded-xl border border-[#F1D7D7] bg-[#FFF5F5] p-4 text-sm text-[#A94444]">
                  {detailError}
                </div>
              ) : details ? (
                <>
                  {/* Profile heading */}
                  <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E3EAE0] bg-white p-4 sm:flex-row sm:items-center sm:p-5">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#EAF3E8] text-lg font-bold text-[#397B4D]">
                        {details.customer.name
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((part) => part[0]?.toUpperCase())
                          .join("") || "C"}
                      </div>

                      <div className="min-w-0">
                        <h3 className="truncate text-base font-bold text-[#294333]">
                          {details.customer.name}
                        </h3>
                        <p className="mt-1 truncate text-xs text-[#879487]">
                          Customer ID: {shortId(details.customer._id)}
                        </p>
                        <span
                          className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold ${
                            details.customer.isBlocked
                              ? "bg-[#FDECEC] text-[#B54747]"
                              : "bg-[#EAF5EA] text-[#327A49]"
                          }`}
                        >
                          {details.customer.isBlocked
                            ? "Blocked account"
                            : "Active account"}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        askStatusChange({
                          _id: details.customer._id,
                          name: details.customer.name,
                          email: details.customer.email,
                          phone: details.customer.phone,
                          isBlocked: details.customer.isBlocked,
                          blockedAt: details.customer.blockedAt,
                          blockedReason: details.customer.blockedReason,
                          createdAt: details.customer.createdAt,
                          stats: {
                            totalOrders: details.stats.totalOrders,
                            deliveredOrders: details.stats.deliveredOrders,
                            cancelledOrders: details.stats.cancelledOrders,
                            totalSpent: details.stats.totalSpent,
                            lastOrderAt: details.stats.lastOrderAt,
                          },
                        })
                      }
                      className={`inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition ${
                        details.customer.isBlocked
                          ? "bg-[#347C4B] text-white hover:bg-[#28673D]"
                          : "bg-[#FFF0EF] text-[#B24C4C] hover:bg-[#FCE2E0]"
                      }`}
                    >
                      {details.customer.isBlocked ? (
                        <CheckCircle2 size={15} />
                      ) : (
                        <Ban size={15} />
                      )}
                      {details.customer.isBlocked
                        ? "Unblock customer"
                        : "Block customer"}
                    </button>
                  </div>

                  {/* Customer statistics */}
                  <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {[
                      {
                        label: "Total orders",
                        value: details.stats.totalOrders,
                        icon: ShoppingBag,
                      },
                      {
                        label: "Delivered",
                        value: details.stats.deliveredOrders,
                        icon: CheckCircle2,
                      },
                      {
                        label: "Pending",
                        value: details.stats.pendingOrders,
                        icon: Clock3,
                      },
                      {
                        label: "Paid spend",
                        value: formatCurrency(details.stats.totalSpent),
                        icon: IndianRupee,
                      },
                    ].map((item) => {
                      const Icon = item.icon;

                      return (
                        <div
                          key={item.label}
                          className="rounded-xl border border-[#E4EBE1] bg-white p-4"
                        >
                          <Icon size={17} className="text-[#58916A]" />
                          <p className="mt-3 text-[10px] text-[#8A978B]">
                            {item.label}
                          </p>
                          <p className="mt-1 text-lg font-bold text-[#294333]">
                            {item.value}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {/* Contact and account information */}
                  <div className="mt-4 grid gap-4 lg:grid-cols-2">
                    <section className="rounded-xl border border-[#E4EBE1] bg-white p-4">
                      <h4 className="text-xs font-bold text-[#36513D]">
                        Contact information
                      </h4>

                      <div className="mt-4 space-y-3">
                        <div className="flex items-center gap-3 text-xs text-[#718073]">
                          <Mail size={15} className="text-[#63936C]" />
                          <span className="break-all">
                            {details.customer.email}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 text-xs text-[#718073]">
                          <Phone size={15} className="text-[#63936C]" />
                          <span>
                            {details.customer.phone || "No phone added"}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 text-xs text-[#718073]">
                          <CalendarDays
                            size={15}
                            className="text-[#63936C]"
                          />
                          <span>
                            Joined {formatDate(details.customer.createdAt)}
                          </span>
                        </div>
                      </div>
                    </section>

                    <section className="rounded-xl border border-[#E4EBE1] bg-white p-4">
                      <h4 className="text-xs font-bold text-[#36513D]">
                        Account activity
                      </h4>

                      <div className="mt-4 space-y-3 text-xs text-[#718073]">
                        <p>
                          Last order:{" "}
                          <strong className="font-semibold text-[#36513D]">
                            {formatDate(details.stats.lastOrderAt)}
                          </strong>
                        </p>

                        <p>
                          Cancelled orders:{" "}
                          <strong className="font-semibold text-[#36513D]">
                            {details.stats.cancelledOrders}
                          </strong>
                        </p>

                        {details.customer.isBlocked && (
                          <>
                            <p>
                              Blocked on:{" "}
                              <strong className="font-semibold text-[#36513D]">
                                {formatDate(details.customer.blockedAt)}
                              </strong>
                            </p>

                            {details.customer.blockedReason && (
                              <p className="break-words">
                                Reason: {details.customer.blockedReason}
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    </section>
                  </div>

                  {/* Saved addresses */}
                  <section className="mt-4 rounded-xl border border-[#E4EBE1] bg-white p-4">
                    <div className="flex items-center gap-2">
                      <MapPin size={16} className="text-[#63936C]" />
                      <h4 className="text-xs font-bold text-[#36513D]">
                        Saved addresses
                      </h4>
                    </div>

                    {details.customer.addresses.length === 0 ? (
                      <p className="mt-4 text-xs text-[#8A978B]">
                        No saved addresses.
                      </p>
                    ) : (
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {details.customer.addresses.map((address, index) => (
                          <div
                            key={`${address.pincode}-${index}`}
                            className="rounded-xl bg-[#F7FAF5] p-3"
                          >
                            <p className="text-xs font-bold text-[#36513D]">
                              {address.name}
                            </p>
                            <p className="mt-1 text-[11px] leading-5 text-[#718073]">
                              {address.addressLine}, {address.city},{" "}
                              {address.state} - {address.pincode}
                            </p>
                            <p className="mt-1 text-[11px] text-[#718073]">
                              {address.phone}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Recent orders */}
                  <section className="mt-4 rounded-xl border border-[#E4EBE1] bg-white p-4">
                    <div className="flex items-center justify-between gap-3">
                      <h4 className="text-xs font-bold text-[#36513D]">
                        Recent orders
                      </h4>
                      <span className="text-[10px] text-[#8A978B]">
                        Latest 10 orders
                      </span>
                    </div>

                    {details.orders.length === 0 ? (
                      <p className="mt-5 text-center text-xs text-[#8A978B]">
                        This customer has not placed an order yet.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {details.orders.map((order) => (
                          <div
                            key={order._id}
                            className="rounded-xl border border-[#EDF0EA] p-3"
                          >
                            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                              <div>
                                <p className="text-xs font-bold text-[#36513D]">
                                  Order #{shortId(order._id)}
                                </p>
                                <p className="mt-1 text-[10px] text-[#8A978B]">
                                  {formatDate(order.createdAt)}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`rounded-full px-2 py-1 text-[9px] font-bold ${getStatusClasses(
                                    order.orderStatus
                                  )}`}
                                >
                                  {order.orderStatus}
                                </span>

                                <span
                                  className={`rounded-full px-2 py-1 text-[9px] font-bold ${getStatusClasses(
                                    order.paymentStatus
                                  )}`}
                                >
                                  {order.paymentStatus}
                                </span>
                              </div>
                            </div>

                            <div className="mt-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
                              <div className="min-w-0">
                                {order.items.map((item, index) => (
                                  <p
                                    key={`${item.name}-${index}`}
                                    className="truncate text-[11px] text-[#718073]"
                                  >
                                    {item.name} × {item.quantity}
                                  </p>
                                ))}
                                <p className="mt-1 text-[10px] text-[#99A399]">
                                  Payment: {order.paymentMethod}
                                </p>
                              </div>

                              <p className="shrink-0 text-sm font-bold text-[#294333]">
                                {formatCurrency(order.total)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Block / unblock confirmation */}
      {actionCustomer && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#14271D]/55 p-4 backdrop-blur-[3px]">
          <div className="w-full max-w-md rounded-2xl border border-[#E3EAE0] bg-white p-5 shadow-2xl sm:p-6">
            <div className="flex items-start gap-3">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                  actionCustomer.isBlocked
                    ? "bg-[#EAF5EA] text-[#327A49]"
                    : "bg-[#FFF0EF] text-[#B24C4C]"
                }`}
              >
                {actionCustomer.isBlocked ? (
                  <CheckCircle2 size={20} />
                ) : (
                  <ShieldAlert size={20} />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold text-[#294333]">
                  {actionCustomer.isBlocked
                    ? "Unblock customer?"
                    : "Block customer?"}
                </h3>

                <p className="mt-1 break-words text-xs leading-5 text-[#829083]">
                  {actionCustomer.isBlocked
                    ? `${actionCustomer.name} will be able to log in and use their customer account again.`
                    : `${actionCustomer.name} will no longer be able to log in or use customer-only features.`}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setActionCustomer(null)}
                aria-label="Close confirmation"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#829083] hover:bg-[#F1F5EF]"
              >
                <X size={17} />
              </button>
            </div>

            {!actionCustomer.isBlocked && (
              <div className="mt-5">
                <label
                  htmlFor="block-reason"
                  className="mb-2 block text-[11px] font-bold text-[#526B57]"
                >
                  Reason for blocking
                  <span className="ml-1 font-normal text-[#9AA69A]">
                    (optional)
                  </span>
                </label>

                <textarea
                  id="block-reason"
                  value={blockReason}
                  onChange={(event) =>
                    setBlockReason(event.target.value.slice(0, 300))
                  }
                  rows={3}
                  placeholder="Add an internal reason for this action..."
                  className="w-full resize-none rounded-xl border border-[#E1E9DE] bg-[#FBFCFA] p-3 text-xs text-[#36513D] outline-none placeholder:text-[#A0AA9F] focus:border-[#78A985] focus:ring-2 focus:ring-[#78A985]/10"
                />

                <p className="mt-1 text-right text-[10px] text-[#9AA69A]">
                  {blockReason.length}/300
                </p>
              </div>
            )}

            {actionError && (
              <p className="mt-3 rounded-lg bg-[#FFF1F1] p-3 text-xs text-[#B54747]">
                {actionError}
              </p>
            )}

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => setActionCustomer(null)}
                className="h-10 flex-1 rounded-xl border border-[#E1E9DE] text-xs font-bold text-[#6D7C6E] transition hover:bg-[#F7FAF5] disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={actionLoading}
                onClick={() => void updateCustomerStatus()}
                className={`flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-xs font-bold text-white transition disabled:cursor-not-allowed disabled:opacity-60 ${
                  actionCustomer.isBlocked
                    ? "bg-[#347C4B] hover:bg-[#28673D]"
                    : "bg-[#B65353] hover:bg-[#9E4242]"
                }`}
              >
                {actionLoading ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : actionCustomer.isBlocked ? (
                  <CheckCircle2 size={14} />
                ) : (
                  <Ban size={14} />
                )}

                {actionLoading
                  ? "Updating..."
                  : actionCustomer.isBlocked
                    ? "Unblock account"
                    : "Block account"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
