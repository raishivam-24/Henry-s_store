"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Loader2 } from "lucide-react";

export default function AdminLogoutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    if (loading) return;

    try {
      setLoading(true);

      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("Logout failed.");
      }

      window.dispatchEvent(
        new Event("henrys-auth-changed")
      );

      router.replace("/login");
      router.refresh();
    } catch {
      alert("Could not log out. Please try again.");
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={loading}
      className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-[#D6E4D2] bg-white/60 px-3 py-3 text-xs font-semibold text-[#536D58] transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:cursor-wait disabled:opacity-60"
    >
      {loading ? (
        <Loader2 size={17} className="animate-spin" />
      ) : (
        <LogOut size={17} />
      )}

      {loading ? "Logging out..." : "Logout"}
    </button>
  );
}