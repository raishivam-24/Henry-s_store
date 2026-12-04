import { redirect } from "next/navigation";

import { requireAdmin } from "@/lib/auth";
import AdminShell from "@/components/admin/AdminShell";
import AdminCustomersManager from "@/components/admin/AdminCustomersManager";

export const dynamic = "force-dynamic";

export default async function AdminCustomersPage() {
  const admin = await requireAdmin();

  if (!admin) {
    redirect("/login?redirectTo=%2Fadmin%2Fcustomers");
  }

  return (
    <AdminShell
      activeItem="customers"
      adminName={admin.name}
      adminEmail={admin.email}
    >
      <AdminCustomersManager />
    </AdminShell>
  );
}