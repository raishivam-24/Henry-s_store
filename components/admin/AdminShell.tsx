
"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Boxes,
  Users,
  Truck,
  Store,
  Menu,
  X,
  ArrowUpRight,
  ChevronRight,
  ShieldCheck,
  Star,
} from "lucide-react";

import AdminLogoutButton from "@/components/admin/AdminLogoutButton";

type AdminShellProps = {
  children: ReactNode;
  activeItem:
    | "overview"
    | "products"
    | "orders"
    | "customers"
    | "shipping"
    | "reviews";
  adminName: string;
  adminEmail: string;
};

const navigation = [
  {
    label: "Overview",
    href: "/admin",
    id: "overview",
    icon: LayoutDashboard,
    section: "WORKSPACE",
  },
  {
    label: "Products",
    href: "/admin/products",
    id: "products",
    icon: Package,
    section: "WORKSPACE",
  },
  {
    label: "Orders",
    href: "/admin/orders",
    id: "orders",
    icon: ShoppingBag,
    section: "OPERATIONS",
  },
  {
    label: "Customers",
    href: "/admin/customers",
    id: "customers",
    icon: Users,
    section: "OPERATIONS",
  },
  {
    label: "Shipping",
    href: "/admin/shipping",
    id: "shipping",
    icon: Truck,
    section: "OPERATIONS",
  },
    {
    label: "Reviews",
    href: "/admin/reviews",
    id: "reviews",
    icon: Star,
    section: "OPERATIONS",
  },
  {
    label: "Inventory",
    href: "/admin#inventory",
    id: "inventory",
    icon: Boxes,
    section: "OPERATIONS",
  },
];

export default function AdminShell({
  children,
  activeItem,
  adminName,
  adminEmail,
}: AdminShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const initials = adminName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  function closeMobileMenu() {
    setMobileOpen(false);
  }

  function renderSidebar() {
    return (
      <div className="flex min-h-full flex-col bg-[#E8F1E5]">
        <div className="border-b border-[#D6E4D2] px-5 py-6">
          <Link
            href="/admin"
            onClick={closeMobileMenu}
            className="block"
          >
            <span className="text-[27px] font-black tracking-[-0.07em] text-[#173B2B]">
              HENRY&apos;S
              <span className="text-[#398878]">.</span>
            </span>

            <span className="mt-1 block text-[9px] font-bold uppercase tracking-[0.23em] text-[#728A75]">
              Store Administration
            </span>
          </Link>
        </div>

        <div className="mx-4 my-5 flex items-center gap-3 rounded-2xl border border-[#D9E7D5] bg-white/80 p-3 shadow-sm">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#79BD83] to-[#39875A] text-sm font-bold text-white shadow-sm">
            {initials || "A"}
          </div>

          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-[#20392E]">
              {adminName}
            </p>

            <p className="mt-1 truncate text-[10px] text-[#788B79]">
              {adminEmail}
            </p>

            <span className="mt-1.5 inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-[#247744]">
              <ShieldCheck size={11} />
              Administrator
            </span>
          </div>
        </div>

        <nav className="flex-1 px-3 pb-5">
          {navigation.map((item, index) => {
            const Icon = item.icon;
            const active = activeItem === item.id;
            const showSection =
              index === 0 ||
              navigation[index - 1].section !== item.section;

            return (
              <div key={item.id}>
                {showSection && (
                  <p className="mb-2 mt-5 px-3 text-[9px] font-bold tracking-[0.19em] text-[#849985]">
                    {item.section}
                  </p>
                )}

                <Link
                  href={item.href}
                  onClick={closeMobileMenu}
                  aria-current={active ? "page" : undefined}
                  className={`group mb-1 flex min-h-11 items-center gap-3 rounded-xl px-3 py-3 text-xs font-semibold transition-all duration-200 ${
                    active
                      ? "bg-gradient-to-r from-[#287D4B] to-[#3E9860] text-white shadow-md shadow-[#287D4B]/20"
                      : "text-[#425B48] hover:bg-[#D8E8D5] hover:text-[#1D633C]"
                  }`}
                >
                  <Icon size={18} strokeWidth={1.8} />

                  <span className="flex-1">{item.label}</span>

                  {active && (
                    <ChevronRight
                      size={15}
                      className="text-white/90"
                    />
                  )}
                </Link>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-[#D6E4D2] p-4">
          <Link
            href="/"
            onClick={closeMobileMenu}
            className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-3 text-xs font-semibold text-[#425B48] transition hover:bg-[#D8E8D5] hover:text-[#1D633C]"
          >
            <Store size={18} />

            <span className="flex-1">View Storefront</span>

            <ArrowUpRight size={14} />
          </Link>

          <div className="mt-2">
            <AdminLogoutButton />
          </div>

          <p className="mt-4 text-center text-[9px] text-[#829482]">
            Henry&apos;s Store · Administration
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[260px] overflow-y-auto border-r border-[#D6E4D2] bg-[#E8F1E5] shadow-sm lg:block">
        {renderSidebar()}
      </aside>

      <header className="sticky top-0 z-40 flex h-[66px] items-center justify-between border-b border-[#D6E4D2] bg-[#F4F8F1] px-4 shadow-sm lg:hidden">
        <Link
          href="/admin"
          className="text-xl font-black tracking-[-0.07em] text-[#173B2B]"
        >
          HENRY&apos;S<span className="text-[#238C78]">.</span>
        </Link>

        <div className="flex items-center gap-3">
          <span className="hidden max-w-[125px] truncate text-[11px] font-semibold text-[#425B48] sm:block">
            {adminName}
          </span>

          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open admin navigation"
            aria-expanded={mobileOpen}
            aria-controls="admin-mobile-navigation"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#D6E4D2] bg-white text-[#247744] transition hover:bg-[#E8F1E5]"
          >
            <Menu size={21} />
          </button>
        </div>
      </header>

      {mobileOpen && (
        <div className="fixed inset-0 z-[100] lg:hidden">
          <button
            type="button"
            aria-label="Close admin navigation"
            onClick={closeMobileMenu}
            className="absolute inset-0 bg-[#173B2B]/45 backdrop-blur-[2px]"
          />

          <aside
            id="admin-mobile-navigation"
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation"
            className="absolute inset-y-0 left-0 flex w-[min(86vw,310px)] flex-col overflow-y-auto border-r border-[#D6E4D2] bg-[#E8F1E5] shadow-2xl"
          >
            <div className="flex justify-end px-4 pt-3">
              <button
                type="button"
                onClick={closeMobileMenu}
                aria-label="Close menu"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#D6E4D2] bg-white text-[#425B48] hover:bg-[#D8E8D5]"
              >
                <X size={18} />
              </button>
            </div>

            {renderSidebar()}
          </aside>
        </div>
      )}

      <div className="min-h-screen min-w-0 lg:pl-[260px]">
        <div className="min-w-0">{children}</div>
      </div>
    </>
  );
}
