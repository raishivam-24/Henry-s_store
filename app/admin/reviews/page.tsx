import { redirect } from "next/navigation";

import { requireAdmin } from "@/lib/auth";
import AdminShell from "@/components/admin/AdminShell";
import AdminReviewsManager from "@/components/admin/AdminReviewsManager";

export const dynamic = "force-dynamic";

export default async function AdminReviewsPage() {
  const admin = await requireAdmin();

  if (!admin) {
    redirect("/login?redirectTo=%2Fadmin%2Freviews");
  }

  return (
    <AdminShell
      activeItem="reviews"
      adminName={admin.name}
      adminEmail={admin.email}
    >
      <AdminReviewsManager />
    </AdminShell>
  );
}
