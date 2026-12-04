import { redirect } from "next/navigation";

import { requireAdmin } from "@/lib/auth";
import AdminShell from "@/components/admin/AdminShell";
import AdminShippingSettings from "@/components/admin/AdminShippingSettings";

export const dynamic = "force-dynamic";

export default async function AdminShippingPage() {
  const admin = await requireAdmin();

  if (!admin) {
    redirect("/login?redirectTo=%2Fadmin%2Fshipping");
  }

  return (
    <AdminShell
      activeItem="shipping"
      adminName={admin.name}
      adminEmail={admin.email}
    >
      <AdminShippingSettings />
    </AdminShell>
  );
}