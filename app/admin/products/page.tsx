import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import AdminProductsManager from "@/components/admin/AdminProductsManager";

export const dynamic = "force-dynamic";

export default async function AdminProductsPage() {
  const admin = await requireAdmin();
  if (!admin) redirect("/login?redirectTo=%2Fadmin%2Fproducts");

  return <AdminProductsManager adminName={admin.name} adminEmail={admin.email} />;
}
