import { redirect } from "next/navigation";
import Link from "next/link";
import {
  LayoutDashboard,
  Package,
  Users,
  ShoppingBag,
  TrendingUp,
  Clock3,
  AlertTriangle,
  ArrowUpRight,
  Store,
  Boxes,
  CircleDollarSign,
  CheckCircle2,
  ChevronRight,
  ShieldCheck,
} from "lucide-react";

import { connectDB } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

import Product from "@/models/Product";
import User from "@/models/User";
import Order from "@/models/Order";

import AdminLogoutButton from "@/components/admin/AdminLogoutButton";

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

function getStatusStyle(status: string) {
  switch (status) {
    case "DELIVERED":
      return "bg-emerald-50 text-emerald-700 ring-emerald-600/10";
    case "CANCELLED":
      return "bg-red-50 text-red-600 ring-red-600/10";
    case "SHIPPED":
      return "bg-blue-50 text-blue-700 ring-blue-600/10";
    case "PROCESSING":
    case "CONFIRMED":
      return "bg-violet-50 text-violet-700 ring-violet-600/10";
    default:
      return "bg-amber-50 text-amber-700 ring-amber-600/10";
  }
}

function formatDate(date?: Date | string) {
  if (!date) return "Date unavailable";

  return new Date(date).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default async function AdminDashboardPage() {
  const admin = await requireAdmin();

  if (!admin) {
    redirect("/login");
  }

  await connectDB();

  const lowStockFilter = {
    isActive: true,
    stock: { $gt: 0, $lte: 5 },
  };

  const [
    activeProducts,
    totalCustomers,
    totalOrders,
    pendingOrders,
    lowStockProducts,
    outOfStockProducts,
    orderValueStats,
    recentOrders,
  ] = await Promise.all([
    Product.countDocuments({ isActive: true }),

    User.countDocuments({ role: "customer" }),

    Order.countDocuments(),

    Order.countDocuments({
      orderStatus: {
        $in: ["PLACED", "CONFIRMED", "PROCESSING"],
      },
    }),

    Product.find(lowStockFilter)
      .sort({ stock: 1 })
      .limit(6)
      .select("name stock price slug")
      .lean(),

    Product.countDocuments({
      isActive: true,
      stock: { $lte: 0 },
    }),

    Order.aggregate([
      {
        $match: {
          orderStatus: { $ne: "CANCELLED" },
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: "$total" },
        },
      },
    ]),

    Order.find()
      .sort({ createdAt: -1 })
      .limit(8)
      .select(
        "_id total orderStatus paymentStatus createdAt shippingAddress items"
      )
      .lean(),
  ]);

  const totalOrderValue = Number(
    orderValueStats[0]?.total ?? 0
  );

  const stats = [
    {
      label: "Active Products",
      value: activeProducts.toLocaleString("en-IN"),
      detail: "Products listed in your store",
      icon: Package,
      iconBg: "bg-emerald-50",
      iconColor: "text-emerald-700",
    },
    {
      label: "Customers",
      value: totalCustomers.toLocaleString("en-IN"),
      detail: "Registered customer accounts",
      icon: Users,
      iconBg: "bg-blue-50",
      iconColor: "text-blue-700",
    },
    {
      label: "Total Orders",
      value: totalOrders.toLocaleString("en-IN"),
      detail: "All customer orders",
      icon: ShoppingBag,
      iconBg: "bg-violet-50",
      iconColor: "text-violet-700",
    },
    {
      label: "Orders To Process",
      value: pendingOrders.toLocaleString("en-IN"),
      detail: "Orders awaiting completion",
      icon: Clock3,
      iconBg: "bg-amber-50",
      iconColor: "text-amber-700",
    },
    {
      label: "Order Value",
      value: currency.format(totalOrderValue),
      detail: "Excludes cancelled orders",
      icon: CircleDollarSign,
      iconBg: "bg-green-50",
      iconColor: "text-green-700",
    },
    {
      label: "Stock Alerts",
      value: (
        lowStockProducts.length + outOfStockProducts
      ).toLocaleString("en-IN"),
      detail: "Products requiring attention",
      icon: AlertTriangle,
      iconBg: "bg-red-50",
      iconColor: "text-red-600",
    },
  ];

  const navigation = [
    {
      label: "Overview",
      href: "#overview",
      icon: LayoutDashboard,
      active: true,
    },
    {
      label: "Products",
      href: "/admin/products",
      icon: Package,
    },
    {
      label: "Recent Orders",
      href: "#recent-orders",
      icon: ShoppingBag,
    },
    {
      label: "Inventory Alerts",
      href: "#inventory",
      icon: Boxes,
    },
  ];

  const initials = admin.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <main className="min-h-screen bg-[#f7f8f2] px-3 py-5 sm:px-5 lg:px-8">
      <div className="mx-auto max-w-[1500px]">
        <div className="grid items-start gap-5 lg:grid-cols-[235px_minmax(0,1fr)]">

          {/* ADMIN SIDEBAR */}
          <aside className="rounded-2xl border border-[#e9ede4] bg-white p-4 shadow-sm lg:sticky lg:top-5">

            <div className="border-b border-[#edf0e9] pb-5">
              <Link href="/" className="block">
                <span className="text-2xl font-black tracking-[-0.07em] text-[#173b2b]">
                  HENRY&apos;S
                  <span className="text-[#238c78]">.</span>
                </span>

                <span className="mt-1 block text-[9px] font-bold uppercase tracking-[0.2em] text-[#829087]">
                  Store Administration
                </span>
              </Link>
            </div>

            {/* Admin profile */}
            <div className="my-5 flex items-center gap-3 rounded-xl bg-[#f5f8f1] p-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#247744] to-[#55a66c] text-sm font-bold text-white shadow-sm">
                {initials || "A"}
              </div>

              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#20392e]">
                  {admin.name}
                </p>

                <p className="mt-1 truncate text-[10px] text-gray-500">
                  {admin.email}
                </p>

                <span className="mt-1.5 inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-[#247744]">
                  <ShieldCheck size={11} />
                  Administrator
                </span>
              </div>
            </div>

            {/* Navigation */}
            <div className="mb-3 px-3 text-[9px] font-bold uppercase tracking-[0.18em] text-[#9aa49a]">
              Workspace
            </div>

            <nav className="flex gap-2 overflow-x-auto lg:block lg:space-y-1.5">
              {navigation.map((item) => {
                const Icon = item.icon;

                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    className={`flex shrink-0 items-center gap-3 rounded-xl px-3 py-3 text-xs font-semibold transition ${
                      item.active
                        ? "bg-gradient-to-r from-[#247744] to-[#318b50] text-white shadow-sm"
                        : "text-[#526356] hover:bg-[#f0f5ef] hover:text-[#247744]"
                    }`}
                  >
                    <Icon size={17} />
                    <span>{item.label}</span>
                    {item.active && (
                      <ChevronRight size={15} className="ml-auto" />
                    )}
                  </Link>
                );
              })}
            </nav>

            {/* Store link */}
            <div className="mt-6 border-t border-[#edf0e9] pt-4">
              <p className="mb-3 px-3 text-[9px] font-bold uppercase tracking-[0.18em] text-[#9aa49a]">
                Store
              </p>

              <Link
                href="/"
                className="flex items-center gap-3 rounded-xl px-3 py-3 text-xs font-semibold text-[#526356] transition hover:bg-[#f0f5ef] hover:text-[#247744]"
              >
                <Store size={17} />
                View Storefront
                <ArrowUpRight size={14} className="ml-auto" />
              </Link>

              <div className="mt-3">
                <AdminLogoutButton />
              </div>
            </div>

            <div className="mt-5 rounded-xl bg-[#f6f8f2] p-3">
              <p className="text-[10px] font-semibold text-[#315b45]">
                Henry&apos;s Store Admin
              </p>
              <p className="mt-1 text-[10px] leading-5 text-[#87958a]">
                Manage your products, customers and orders from one place.
              </p>
            </div>
          </aside>

          {/* MAIN DASHBOARD */}
          <section id="overview" className="min-w-0">

            {/* Top bar */}
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#398878]">
                  Workspace / Overview
                </p>
                <h1 className="mt-1 text-xl font-bold text-[#20392e] sm:text-2xl">
                  Store Dashboard
                </h1>
              </div>

              <Link
                href="/"
                className="inline-flex items-center gap-2 rounded-full border border-[#e1e8dd] bg-white px-4 py-2 text-xs font-semibold text-[#315b45] shadow-sm transition hover:border-[#247744] hover:bg-[#f5f8f1]"
              >
                <Store size={15} />
                Visit Store
                <ArrowUpRight size={13} />
              </Link>
            </div>

            {/* Welcome banner */}
            <section className="relative isolate mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-[#dcebcf] via-[#cce2bc] to-[#b6d49f] p-6 shadow-sm sm:p-8">
              <div className="pointer-events-none absolute -right-14 -top-24 -z-10 h-72 w-72 rounded-full border border-white/40" />
              <div className="pointer-events-none absolute -right-3 -top-10 -z-10 h-48 w-48 rounded-full border border-white/40" />
              <div className="pointer-events-none absolute -bottom-24 right-32 -z-10 h-48 w-48 rounded-full bg-white/25 blur-3xl" />

              <div className="relative z-10 max-w-2xl">
                <span className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/55 px-3 py-1.5 text-[9px] font-bold uppercase tracking-[0.16em] text-[#315b45]">
                  <CheckCircle2 size={13} />
                  Store overview
                </span>

                <h2 className="mt-4 text-2xl font-bold tracking-tight text-[#173b2b] sm:text-3xl">
                  Welcome back, {admin.name.split(" ")[0]}!
                </h2>

                <p className="mt-2 max-w-lg text-xs leading-6 text-[#45634c] sm:text-sm">
                  Here&apos;s your store&apos;s latest activity. Keep track of
                  orders, customers, product performance and inventory.
                </p>

                <a
                  href="#recent-orders"
                  className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#1d392d] px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#294b3b]"
                >
                  View recent activity
                  <ArrowUpRight size={15} />
                </a>
              </div>
            </section>

            {/* Statistics */}
            <section className="mb-7">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#20392e]">
                    Business Overview
                  </h3>
                  <p className="mt-1 text-[10px] text-gray-500">
                    A snapshot of your store&apos;s performance
                  </p>
                </div>

                <span className="rounded-full bg-white px-3 py-1.5 text-[9px] font-semibold text-[#65806a] ring-1 ring-[#e9ede4]">
                  Live database data
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
                {stats.map((stat) => {
                  const Icon = stat.icon;

                  return (
                    <div
                      key={stat.label}
                      className="group rounded-2xl border border-[#e9ede4] bg-white p-4 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md sm:p-5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={`flex h-10 w-10 items-center justify-center rounded-xl ${stat.iconBg} ${stat.iconColor}`}
                        >
                          <Icon size={19} strokeWidth={1.8} />
                        </div>

                        <ArrowUpRight
                          size={15}
                          className="text-[#c1c9bf] transition group-hover:text-[#398878]"
                        />
                      </div>

                      <p className="mt-5 break-words text-xl font-bold tracking-tight text-[#20392e] sm:text-2xl">
                        {stat.value}
                      </p>

                      <p className="mt-1 text-[11px] font-semibold text-[#526356]">
                        {stat.label}
                      </p>

                      <p className="mt-1 text-[9px] leading-4 text-[#9aa49a]">
                        {stat.detail}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Inventory summary */}
            <section
              id="inventory"
              className="mb-7 grid gap-4 sm:grid-cols-2"
            >
              <div className="flex items-center justify-between rounded-2xl border border-[#e9ede4] bg-white p-5 shadow-sm">
                <div>
                  <p className="text-xs font-semibold text-[#526356]">
                    Low Stock Products
                  </p>
                  <p className="mt-2 text-2xl font-bold text-amber-600">
                    {lowStockProducts.length}
                  </p>
                  <p className="mt-1 text-[10px] text-gray-400">
                    Between 1 and 5 units
                  </p>
                </div>

                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
                  <Boxes size={23} />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-[#e9ede4] bg-white p-5 shadow-sm">
                <div>
                  <p className="text-xs font-semibold text-[#526356]">
                    Out of Stock
                  </p>
                  <p className="mt-2 text-2xl font-bold text-red-600">
                    {outOfStockProducts}
                  </p>
                  <p className="mt-1 text-[10px] text-gray-400">
                    Active products with zero stock
                  </p>
                </div>

                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
                  <AlertTriangle size={23} />
                </div>
              </div>
            </section>

            {/* Recent orders and inventory list */}
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(270px,1fr)]">

              {/* Recent orders */}
              <section
                id="recent-orders"
                className="min-w-0 overflow-hidden rounded-2xl border border-[#e9ede4] bg-white shadow-sm"
              >
                <div className="flex items-center justify-between border-b border-[#edf0e9] px-5 py-5">
                  <div>
                    <h3 className="text-sm font-bold text-[#20392e]">
                      Recent Orders
                    </h3>
                    <p className="mt-1 text-[10px] text-gray-500">
                      Latest customer purchases
                    </p>
                  </div>

                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f0f5ed] text-[#247744]">
                    <ShoppingBag size={17} />
                  </div>
                </div>

                {recentOrders.length === 0 ? (
                  <div className="px-5 py-14 text-center">
                    <ShoppingBag
                      size={30}
                      className="mx-auto text-[#bac8b9]"
                    />
                    <p className="mt-3 text-sm font-semibold text-[#526356]">
                      No orders yet
                    </p>
                    <p className="mt-1 text-xs text-gray-400">
                      New customer orders will appear here.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[620px] text-left">
                      <thead className="bg-[#f8faf6] text-[9px] font-bold uppercase tracking-wider text-[#89968a]">
                        <tr>
                          <th className="px-5 py-4">Order</th>
                          <th className="px-5 py-4">Customer</th>
                          <th className="px-5 py-4">Amount</th>
                          <th className="px-5 py-4">Status</th>
                          <th className="px-5 py-4">Date</th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-[#edf0e9]">
                        {recentOrders.map((order) => {
                          const status = order.orderStatus || "PLACED";

                          return (
                            <tr
                              key={String(order._id)}
                              className="transition hover:bg-[#fafcf8]"
                            >
                              <td className="px-5 py-4">
                                <span className="text-xs font-bold text-[#247744]">
                                  #{String(order._id)
                                    .slice(-8)
                                    .toUpperCase()}
                                </span>
                              </td>

                              <td className="px-5 py-4">
                                <span className="block max-w-[140px] truncate text-xs font-semibold text-[#20392e]">
                                  {order.shippingAddress?.name || "Customer"}
                                </span>
                                <span className="mt-1 block text-[9px] text-gray-400">
                                  {order.items.length} item(s)
                                </span>
                              </td>

                              <td className="px-5 py-4 text-xs font-bold text-[#20392e]">
                                {currency.format(Number(order.total || 0))}
                              </td>

                              <td className="px-5 py-4">
                                <span
                                  className={`inline-flex rounded-full px-2.5 py-1 text-[9px] font-bold ring-1 ring-inset ${getStatusStyle(status)}`}
                                >
                                  {status.replaceAll("_", " ")}
                                </span>
                              </td>

                              <td className="px-5 py-4 whitespace-nowrap text-[10px] text-gray-500">
                                {formatDate(order.createdAt)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="border-t border-[#edf0e9] px-5 py-3">
                  <span className="text-[10px] text-gray-400">
                    Showing the latest {recentOrders.length} orders
                  </span>
                </div>
              </section>

              {/* Low stock list */}
              <section className="overflow-hidden rounded-2xl border border-[#e9ede4] bg-white shadow-sm">
                <div className="flex items-center justify-between border-b border-[#edf0e9] px-5 py-5">
                  <div>
                    <h3 className="text-sm font-bold text-[#20392e]">
                      Inventory Attention
                    </h3>
                    <p className="mt-1 text-[10px] text-gray-500">
                      Products needing restocking
                    </p>
                  </div>

                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <AlertTriangle size={17} />
                  </div>
                </div>

                {lowStockProducts.length === 0 ? (
                  <div className="px-5 py-12 text-center">
                    <CheckCircle2
                      size={28}
                      className="mx-auto text-emerald-600"
                    />
                    <p className="mt-3 text-xs font-semibold text-[#526356]">
                      Inventory looks good
                    </p>
                    <p className="mt-1 text-[10px] text-gray-400">
                      No low-stock products found.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#edf0e9] px-5">
                    {lowStockProducts.map((product) => (
                      <div
                        key={String(product._id)}
                        className="flex items-center justify-between gap-3 py-4"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[#20392e]">
                            {product.name}
                          </p>
                          <p className="mt-1 truncate text-[9px] text-gray-400">
                            {product.slug}
                          </p>
                        </div>

                        <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-[9px] font-bold text-amber-700">
                          {product.stock} left
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="border-t border-[#edf0e9] bg-[#fafcf8] px-5 py-4">
                  <p className="text-[10px] leading-5 text-gray-500">
                    Keep your stock updated to avoid missed customer orders.
                  </p>
                </div>
              </section>
            </div>

            {/* Footer */}
            <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#e4e9df] py-5">
              <p className="text-[10px] text-[#89968a]">
                Henry&apos;s Store · Administration
              </p>

              <p className="flex items-center gap-1.5 text-[10px] font-medium text-[#63816a]">
                <CheckCircle2 size={12} />
                Connected to store database
              </p>
            </footer>
          </section>
        </div>
      </div>
    </main>
  );
}