
import { redirect } from "next/navigation";

import { requireAdmin } from "@/lib/auth";
import AdminShell from "@/components/admin/AdminShell";
import AdminOrdersManager from "@/components/admin/AdminOrdersManager";

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage() {
  const admin = await requireAdmin();

  if (!admin) {
    redirect("/login?redirectTo=%2Fadmin%2Forders");
  }

  return (
    <AdminShell
      activeItem="orders"
      adminName={admin.name}
      adminEmail={admin.email}
    >
      <AdminOrdersManager />
    </AdminShell>
  );
}
