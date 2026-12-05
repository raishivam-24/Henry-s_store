
"use client";

import AdminShell from "@/components/admin/AdminShell";
import {
  useCallback,
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  Search,
  Plus,
  Package,
  Edit3,
  Archive,
  Trash2,
  ChevronLeft,
  ChevronRight,
  X,
  Loader2,
  Image as ImageIcon,
  RefreshCw,
  SlidersHorizontal,
  CheckCircle2,
  AlertCircle,
  UploadCloud,
  Star,
} from "lucide-react";

type ProductRecord = {
  _id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  concern?: string;
  ingredients?: string[];
  price: number | null;
  originalPrice: number | null;
  image: string;
  images?: string[];
  stock: number | null;
  rating?: number;
  reviewCount?: number;
  badge?: string;
  isFeatured: boolean;
  isActive: boolean;
};

type ProductForm = {
  name: string;
  slug: string;
  description: string;
  category: string;
  concern: string;
  ingredients: string;
  price: string;
  originalPrice: string;
  image: string;
  images: string;
  stock: string;
  badge: string;
  isFeatured: boolean;
  isActive: boolean;
};

type StatusFilter = "all" | "active" | "inactive";
type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};
type AdminProductsManagerProps = {
  adminName: string;
  adminEmail: string;
};
type ApiResult = {
  success?: boolean;
  message?: string;
  errors?: string[];
  products?: ProductRecord[];
  product?: ProductRecord;
  pagination?: Pagination;
  references?: { orders: number; reviews: number };
  image?: {
    url: string;
    publicId: string;
    format: string;
    width: number;
    height: number;
    bytes: number;
  };
};

const EMPTY_FORM: ProductForm = {
  name: "",
  slug: "",
  description: "",
  category: "",
  concern: "",
  ingredients: "",
  price: "",
  originalPrice: "",
  image: "",
  images: "",
  stock: "",
  badge: "",
  isFeatured: false,
  isActive: false,
};

const PAGE_SIZE = 20;
const MAX_IMAGE_SIZE = 4 * 1024 * 1024;

const inputClass =
  "mt-1.5 min-h-11 w-full rounded-xl border border-[#dfe7dc] bg-white px-3.5 py-3 text-sm text-[#263b32] outline-none transition placeholder:text-[#a0aaa0] focus:border-[#398d7d] focus:ring-4 focus:ring-[#398d7d]/10";

const labelClass = "block text-xs font-semibold text-[#405447]";

export default function AdminProductsManager({
  adminName,
  adminEmail,
}: AdminProductsManagerProps) {
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });

  const [status, setStatus] = useState<StatusFilter>("all");
  const [searchDraft, setSearchDraft] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ProductForm>({ ...EMPTY_FORM });

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(pagination.page),
        limit: String(PAGE_SIZE),
        status,
      });

      if (appliedSearch) {
        params.set("search", appliedSearch);
      }

      const response = await fetch(
        `/api/admin/products?${params.toString()}`,
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Unable to load products."
        );
      }

      setProducts(
        Array.isArray(result.products) ? result.products : []
      );

      if (result.pagination) {
        setPagination((current) => ({
          ...current,
          ...result.pagination,
        }));
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load products."
      );
    } finally {
      setLoading(false);
    }
  }, [pagination.page, status, appliedSearch]);

  // Defer loading until after the effect has completed.
  useEffect(() => {
    let cancelled = false;

    queueMicrotask(() => {
      if (!cancelled) {
        void loadProducts();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [loadProducts]);

  function updateField<K extends keyof ProductForm>(
    key: K,
    value: ProductForm[K]
  ) {
    setForm((current) => ({
      ...current,
      [key]: value,
    }));
  }

  function openCreateModal() {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
    setError("");
    setUploadError("");
    setNotice("");
    setModalOpen(true);
  }

  function openEditModal(product: ProductRecord) {
    setEditingId(product._id);

    setForm({
      name: product.name || "",
      slug: product.slug || "",
      description: product.description || "",
      category: product.category || "",
      concern: product.concern || "",
      ingredients: (product.ingredients || []).join(", "),
      price:
        product.price === null ? "" : String(product.price),
      originalPrice:
        product.originalPrice === null
          ? ""
          : String(product.originalPrice),
      image: product.image || "",
      images: (product.images || [])
        .filter((image) => image !== product.image)
        .join("\n"),
      stock:
        product.stock === null ? "" : String(product.stock),
      badge: product.badge || "",
      isFeatured: Boolean(product.isFeatured),
      isActive: Boolean(product.isActive),
    });

    setError("");
    setUploadError("");
    setNotice("");
    setModalOpen(true);
  }

  function closeModal() {
    if (saving || uploading) return;

    setModalOpen(false);
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
    setUploadError("");
  }

  async function handleImageUpload(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const input = event.currentTarget;
    const file = input.files?.[0];

    input.value = "";

    if (!file) return;

    setUploadError("");

    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type)
    ) {
      setUploadError("Choose a JPEG, PNG or WebP image.");
      return;
    }

    if (file.size === 0 || file.size > MAX_IMAGE_SIZE) {
      setUploadError(
        "Image must be larger than 0 and no more than 4 MB."
      );
      return;
    }

    setUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch(
        "/api/admin/products/upload",
        {
          method: "POST",
          credentials: "include",
          cache: "no-store",
          body: formData,
        }
      );

      const result: ApiResult = await response.json();

      if (
        !response.ok ||
        !result.success ||
        !result.image?.url
      ) {
        throw new Error(
          result.message || "Image upload failed."
        );
      }

      setForm((current) => ({
        ...current,
        image: result.image!.url,
      }));

      setNotice("Product image uploaded successfully.");
      setUploadError("");
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : "Unable to upload image."
      );
    } finally {
      setUploading(false);
    }
  }

  function parseNumber(
    value: string,
    fieldName: string
  ): number | null {
    if (!value.trim()) return null;

    const parsed = Number(value);

    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error(
        `${fieldName} must be a valid non-negative number.`
      );
    }

    return parsed;
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (uploading) {
      setError("Please wait until the image upload finishes.");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const price = parseNumber(form.price, "Price");
      const originalPrice = parseNumber(
        form.originalPrice,
        "Original price"
      );
      const stock = parseNumber(form.stock, "Stock");

      if (stock !== null && !Number.isInteger(stock)) {
        throw new Error("Stock must be a whole number.");
      }

      if (
        form.isActive &&
        (price === null || price <= 0 || stock === null)
      ) {
        throw new Error(
          "Enter a positive price and stock quantity before activating this product."
        );
      }

      if (!form.image.trim()) {
        throw new Error("A main product image is required.");
      }

      const images = form.images
        .split("\n")
        .map((value) => value.trim())
        .filter(Boolean);

      const ingredients = form.ingredients
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);

      const payload = {
        name: form.name.trim(),
        ...(form.slug.trim()
          ? { slug: form.slug.trim() }
          : {}),
        description: form.description.trim(),
        category: form.category.trim(),
        concern: form.concern.trim(),
        ingredients,
        price,
        originalPrice,
        image: form.image.trim(),
        images: images.slice(0, 8),
        stock,
        badge: form.badge.trim(),
        isFeatured: form.isFeatured,
        isActive: form.isActive,
      };

      const endpoint = editingId
        ? `/api/admin/products/${editingId}`
        : "/api/admin/products";

      const response = await fetch(endpoint, {
        method: editingId ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify(payload),
      });

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.errors?.join(" ") ||
            result.message ||
            "Could not save product."
        );
      }

      setNotice(
        editingId
          ? "Product updated successfully."
          : "Product created successfully."
      );

      setModalOpen(false);
      setEditingId(null);
      setForm({ ...EMPTY_FORM });

      await loadProducts();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save product."
      );
    } finally {
      setSaving(false);
    }
  }

  async function archiveProduct(product: ProductRecord) {
    const confirmed = window.confirm(
      `Archive "${product.name}"? It will no longer appear in the active storefront catalogue.`
    );

    if (!confirmed) return;

    setBusyId(product._id);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/products/${product._id}`,
        {
          method: "DELETE",
          credentials: "include",
          cache: "no-store",
        }
      );

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Could not archive product."
        );
      }

      setNotice(`${product.name} was archived.`);
      await loadProducts();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not archive product."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function permanentlyDeleteProduct(
    product: ProductRecord
  ) {
    const confirmation = window.prompt(
      `This action cannot be undone.\n\nType "${product.name}" to permanently delete this product.`
    );

    if (confirmation === null) return;

    if (confirmation.trim() !== product.name) {
      setError(
        "Product name did not match. Nothing was deleted."
      );
      return;
    }

    setBusyId(product._id);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        `/api/admin/products/${product._id}/permanent`,
        {
          method: "DELETE",
          credentials: "include",
          cache: "no-store",
        }
      );

      const result: ApiResult = await response.json();

      if (!response.ok || !result.success) {
        let message =
          result.message || "Permanent deletion failed.";

        if (result.references) {
          message += ` Orders referencing product: ${result.references.orders}. Reviews referencing product: ${result.references.reviews}.`;
        }

        throw new Error(message);
      }

      setNotice(
        `${product.name} was permanently deleted from the product database.`
      );

      await loadProducts();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to permanently delete product."
      );
    } finally {
      setBusyId(null);
    }
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setPagination((current) => ({
      ...current,
      page: 1,
    }));

    setAppliedSearch(searchDraft.trim());
  }

  function changeStatus(nextStatus: StatusFilter) {
    setStatus(nextStatus);

    setPagination((current) => ({
      ...current,
      page: 1,
    }));
  }

  function changePage(nextPage: number) {
    setPagination((current) => ({
      ...current,
      page: Math.max(
        1,
        Math.min(
          Math.max(1, current.totalPages),
          nextPage
        )
      ),
    }));
  }

  const activeOnPage = products.filter(
    (item) => item.isActive
  ).length;

  const inactiveOnPage = products.length - activeOnPage;

  const imageStyle = (url: string) =>
    url
      ? {
          backgroundImage: `url(${JSON.stringify(url).slice(1, -1)})`,
        }
      : undefined;

  function productActions(product: ProductRecord) {
    const isBusy = busyId === product._id;

    return (
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => openEditModal(product)}
          disabled={isBusy}
          aria-label={`Edit ${product.name}`}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-[#e5ebe2] px-3 text-[10px] font-semibold text-[#536557] transition hover:border-[#b8d1b8] hover:bg-[#f0f5ed] hover:text-[#247744] disabled:opacity-50"
        >
          <Edit3 size={13} />
          Edit
        </button>

        {product.isActive ? (
          <button
            type="button"
            onClick={() => void archiveProduct(product)}
            disabled={isBusy}
            aria-label={`Archive ${product.name}`}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-[#f0e2df] px-3 text-[10px] font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
          >
            {isBusy ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Archive size={13} />
            )}
            Archive
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void permanentlyDeleteProduct(product)}
            disabled={isBusy}
            aria-label={`Permanently delete ${product.name}`}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-red-200 px-3 text-[10px] font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
          >
            {isBusy ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Trash2 size={13} />
            )}
            Delete
          </button>
        )}
      </div>
    );
  }

  return (
    <AdminShell
      activeItem="products"
      adminName={adminName}
      adminEmail={adminEmail}
    >
      <main className="min-h-screen min-w-0 bg-[#f7f8f2] px-3 py-5 sm:px-5 sm:py-7 lg:px-8 lg:py-8">
        <div className="mx-auto max-w-[1450px]">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#398878]">
                Workspace / Catalogue management
              </p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#20392e] sm:text-4xl">
                Products
              </h1>
              <p className="mt-1 text-sm text-[#788478]">
                Manage your catalogue, pricing, stock and product visibility.
              </p>
            </div>

            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#247744] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1d6037] sm:w-auto"
            >
              <Plus size={17} />
              Add product
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              <span className="flex items-start gap-2">
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                {error}
              </span>
              <button
                type="button"
                onClick={() => setError("")}
                aria-label="Dismiss error"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800"
            >
              <span className="flex items-start gap-2">
                <CheckCircle2
                  size={16}
                  className="mt-0.5 shrink-0"
                />
                {notice}
              </span>
              <button
                type="button"
                onClick={() => setNotice("")}
                aria-label="Dismiss message"
              >
                <X size={16} />
              </button>
            </div>
          )}

          <section className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <article className="rounded-2xl border border-[#e6ebe2] bg-white p-4 shadow-sm sm:p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#788478]">
                  Matching products
                </p>
                <Package size={19} className="text-[#247744]" />
              </div>
              <p className="mt-3 text-2xl font-bold text-[#20392e] sm:text-3xl">
                {pagination.total.toLocaleString("en-IN")}
              </p>
              <p className="mt-1 text-[10px] text-[#929c91]">
                Current search and filter
              </p>
            </article>

            <article className="rounded-2xl border border-[#e6ebe2] bg-white p-4 shadow-sm sm:p-5">
              <p className="text-xs text-[#788478]">
                Active on this page
              </p>
              <p className="mt-3 text-2xl font-bold text-[#247744] sm:text-3xl">
                {activeOnPage}
              </p>
              <p className="mt-1 text-[10px] text-[#929c91]">
                Published in the storefront
              </p>
            </article>

            <article className="rounded-2xl border border-[#e6ebe2] bg-white p-4 shadow-sm sm:p-5">
              <p className="text-xs text-[#788478]">
                Inactive on this page
              </p>
              <p className="mt-3 text-2xl font-bold text-amber-700 sm:text-3xl">
                {inactiveOnPage}
              </p>
              <p className="mt-1 text-[10px] text-[#929c91]">
                Hidden from the storefront
              </p>
            </article>
          </section>

          <section className="mb-5 rounded-2xl border border-[#e6ebe2] bg-white p-3 shadow-sm sm:p-4">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <form
                onSubmit={handleSearch}
                className="flex w-full flex-col gap-2 sm:flex-row xl:max-w-xl"
              >
                <div className="relative min-w-0 flex-1">
                  <Search
                    size={17}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#89968a]"
                  />
                  <input
                    value={searchDraft}
                    onChange={(event) =>
                      setSearchDraft(event.target.value)
                    }
                    placeholder="Search product name, category or slug..."
                    aria-label="Search products"
                    className="h-11 w-full rounded-full border border-[#e1e8df] bg-[#fafbf8] pl-10 pr-4 text-sm outline-none focus:border-[#398d7d] focus:ring-4 focus:ring-[#398d7d]/10"
                  />
                </div>

                <button
                  type="submit"
                  className="min-h-11 rounded-full bg-[#20392e] px-5 text-sm font-semibold text-white transition hover:bg-[#315541]"
                >
                  Search
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 hidden items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#929c91] sm:inline-flex">
                  <SlidersHorizontal size={13} />
                  Filter
                </span>

                {(
                  ["all", "active", "inactive"] as StatusFilter[]
                ).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => changeStatus(value)}
                    aria-pressed={status === value}
                    className={`min-h-10 flex-1 rounded-full px-3.5 py-2 text-xs font-semibold capitalize transition sm:flex-none sm:px-4 ${
                      status === value
                        ? "bg-[#247744] text-white"
                        : "bg-[#f1f5ef] text-[#536557] hover:bg-[#e7eee4]"
                    }`}
                  >
                    {value === "all" ? "All products" : value}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => void loadProducts()}
                  disabled={loading}
                  aria-label="Refresh products"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#e1e8df] text-[#536557] transition hover:bg-[#f1f5ef] disabled:opacity-50"
                >
                  <RefreshCw
                    size={15}
                    className={loading ? "animate-spin" : ""}
                  />
                </button>
              </div>
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-[#e6ebe2] bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#edf0e9] px-4 py-4 sm:px-5">
              <div>
                <h2 className="text-base font-bold text-[#20392e] sm:text-lg">
                  Product catalogue
                </h2>
                <p className="mt-0.5 text-[10px] text-[#929c91]">
                  Manage product details and availability
                </p>
              </div>
              <p className="text-[10px] text-[#89968a] sm:text-[11px]">
                {pagination.total === 0
                  ? "No products found"
                  : `Showing ${
                      (pagination.page - 1) * pagination.limit + 1
                    }–${Math.min(
                      pagination.page * pagination.limit,
                      pagination.total
                    )} of ${pagination.total}`}
              </p>
            </div>

            {loading ? (
              <div className="flex min-h-56 items-center justify-center gap-3 text-sm text-[#647568]">
                <Loader2 size={20} className="animate-spin" />
                Loading products...
              </div>
            ) : products.length === 0 ? (
              <div className="flex min-h-64 flex-col items-center justify-center px-5 py-10 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#eff4ec] text-[#247744]">
                  <Package size={25} />
                </div>
                <h3 className="mt-4 text-sm font-bold text-[#20392e]">
                  No products found
                </h3>
                <p className="mt-1 max-w-sm text-xs leading-5 text-[#89968a]">
                  Try another search or filter, or add your first product.
                </p>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="mt-4 min-h-10 rounded-full bg-[#247744] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1d6037]"
                >
                  Add product
                </button>
              </div>
            ) : (
              <>
                {/* Mobile cards */}
                <div className="space-y-3 p-3 sm:hidden">
                  {products.map((product) => (
                    <article
                      key={product._id}
                      className="rounded-2xl border border-[#e7ece3] bg-[#fcfdfa] p-3 shadow-sm"
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className="flex h-[68px] w-[68px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#e8eee4] bg-[#f1f3ed] bg-contain bg-center bg-no-repeat"
                          style={imageStyle(product.image)}
                        >
                          {!product.image && (
                            <ImageIcon
                              size={21}
                              className="text-[#a0aa9f]"
                            />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="line-clamp-2 text-sm font-bold text-[#20392e]">
                              {product.name}
                            </h3>
                            {product.isFeatured && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-semibold text-amber-700">
                                <Star size={10} />
                                Featured
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] text-[#829087]">
                            {product.category}
                          </p>
                          <p className="mt-1 truncate text-[10px] text-[#a0aaa0]">
                            /{product.slug}
                          </p>
                          <span
                            className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-[9px] font-semibold ${
                              product.isActive
                                ? "bg-green-50 text-green-700"
                                : "bg-gray-100 text-gray-600"
                            }`}
                          >
                            {product.isActive ? "Active" : "Inactive"}
                          </span>
                        </div>
                      </div>

                      <div className="my-3 grid grid-cols-3 gap-2 border-y border-[#edf0e9] py-3">
                        <div>
                          <p className="text-[9px] uppercase tracking-wide text-[#929c91]">
                            Price
                          </p>
                          <p className="mt-1 text-xs font-bold text-[#20392e]">
                            {typeof product.price === "number"
                              ? `₹${product.price.toLocaleString("en-IN")}`
                              : "Not set"}
                          </p>
                          {typeof product.originalPrice === "number" &&
                            typeof product.price === "number" &&
                            product.originalPrice > product.price && (
                              <p className="text-[9px] text-[#99a299] line-through">
                                ₹{product.originalPrice.toLocaleString("en-IN")}
                              </p>
                            )}
                        </div>

                        <div>
                          <p className="text-[9px] uppercase tracking-wide text-[#929c91]">
                            Stock
                          </p>
                          <p
                            className={`mt-1 text-xs font-bold ${
                              product.stock === null || product.stock === 0
                                ? "text-red-600"
                                : product.stock <= 5
                                  ? "text-amber-700"
                                  : "text-[#536557]"
                            }`}
                          >
                            {product.stock === null
                              ? "Not set"
                              : product.stock}
                          </p>
                        </div>

                        <div>
                          <p className="text-[9px] uppercase tracking-wide text-[#929c91]">
                            Reviews
                          </p>
                          <p className="mt-1 text-xs font-bold text-[#536557]">
                            {product.reviewCount ?? 0}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] text-[#89968a]">
                          Product actions
                        </span>
                        {productActions(product)}
                      </div>
                    </article>
                  ))}
                </div>

                {/* Desktop/tablet table */}
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full min-w-[850px] text-left">
                    <thead className="bg-[#f8faf6] text-[10px] uppercase tracking-wider text-[#89968a]">
                      <tr>
                        <th className="px-5 py-3 font-semibold">Product</th>
                        <th className="px-4 py-3 font-semibold">Category</th>
                        <th className="px-4 py-3 font-semibold">Price</th>
                        <th className="px-4 py-3 font-semibold">Stock</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-5 py-3 text-right font-semibold">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#edf0e9]">
                      {products.map((product) => (
                        <tr
                          key={product._id}
                          className="transition hover:bg-[#fbfcfa]"
                        >
                          <td className="px-5 py-4">
                            <div className="flex min-w-0 items-center gap-3">
                              <div
                                className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#edf0e9] bg-[#f1f3ed] bg-contain bg-center bg-no-repeat"
                                style={imageStyle(product.image)}
                              >
                                {!product.image && (
                                  <ImageIcon
                                    size={18}
                                    className="text-[#a0aa9f]"
                                  />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="max-w-[240px] truncate text-xs font-bold text-[#263b32]">
                                  {product.name}
                                </p>
                                <p className="mt-1 max-w-[240px] truncate text-[10px] text-[#929c91]">
                                  /{product.slug}
                                </p>
                                {product.isFeatured && (
                                  <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-semibold text-amber-700">
                                    <Star size={10} />
                                    Featured
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-4 text-xs text-[#536557]">
                            {product.category}
                          </td>

                          <td className="px-4 py-4">
                            {typeof product.price === "number" ? (
                              <div>
                                <p className="text-xs font-bold text-[#263b32]">
                                  ₹{product.price.toLocaleString("en-IN")}
                                </p>
                                {typeof product.originalPrice === "number" &&
                                  product.originalPrice > product.price && (
                                    <p className="mt-1 text-[10px] text-[#99a299] line-through">
                                      ₹{product.originalPrice.toLocaleString("en-IN")}
                                    </p>
                                  )}
                              </div>
                            ) : (
                              <span className="text-xs text-amber-700">
                                Not set
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-4">
                            <span
                              className={`text-xs font-semibold ${
                                product.stock === null || product.stock === 0
                                  ? "text-red-600"
                                  : product.stock <= 5
                                    ? "text-amber-700"
                                    : "text-[#536557]"
                              }`}
                            >
                              {product.stock === null
                                ? "Not set"
                                : product.stock}
                            </span>
                          </td>

                          <td className="px-4 py-4">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                                product.isActive
                                  ? "bg-green-50 text-green-700"
                                  : "bg-gray-100 text-gray-600"
                              }`}
                            >
                              {product.isActive ? "Active" : "Inactive"}
                            </span>
                          </td>

                          <td className="px-5 py-4">
                            <div className="flex justify-end">
                              {productActions(product)}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-col gap-3 border-t border-[#edf0e9] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <p className="text-center text-[11px] text-[#89968a] sm:text-left">
                    Page {pagination.page} of{" "}
                    {Math.max(1, pagination.totalPages)}
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => changePage(pagination.page - 1)}
                      disabled={pagination.page <= 1 || loading}
                      className="flex min-h-9 flex-1 items-center justify-center gap-1 rounded-full border border-[#e1e8df] px-3 text-xs font-semibold text-[#536557] transition hover:bg-[#f1f5ef] disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
                    >
                      <ChevronLeft size={15} />
                      Previous
                    </button>
                    <button
                      type="button"
                      onClick={() => changePage(pagination.page + 1)}
                      disabled={
                        pagination.page >= pagination.totalPages || loading
                      }
                      className="flex min-h-9 flex-1 items-center justify-center gap-1 rounded-full border border-[#e1e8df] px-3 text-xs font-semibold text-[#536557] transition hover:bg-[#f1f5ef] disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
                    >
                      Next
                      <ChevronRight size={15} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>

        {/* Add/edit modal */}
        {modalOpen && (
          <div
            className="fixed inset-0 z-[120] flex items-end justify-center bg-[#14251b]/60 p-0 backdrop-blur-sm sm:items-center sm:p-5"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                closeModal();
              }
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="product-form-title"
              className="max-h-[96dvh] w-full max-w-3xl overflow-y-auto rounded-t-3xl bg-[#fbfcf9] shadow-2xl sm:max-h-[92vh] sm:rounded-3xl"
            >
              <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#e9eee6] bg-white/95 px-4 py-4 backdrop-blur sm:px-7">
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#398878]">
                    Henry&apos;s Store catalogue
                  </p>
                  <h2
                    id="product-form-title"
                    className="mt-1 text-lg font-bold text-[#20392e]"
                  >
                    {editingId ? "Edit product" : "Add new product"}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={saving || uploading}
                  aria-label="Close product form"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f0f4ed] text-[#536557] hover:bg-[#e5ede2] disabled:opacity-50"
                >
                  <X size={18} />
                </button>
              </div>

              <form
                onSubmit={handleSubmit}
                className="space-y-6 p-4 sm:p-7"
              >
                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
                  >
                    {error}
                  </div>
                )}

                <section>
                  <h3 className="mb-3 text-sm font-bold text-[#20392e]">
                    Basic information
                  </h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className={labelClass}>
                      Product name *
                      <input
                        required
                        minLength={2}
                        maxLength={120}
                        value={form.name}
                        onChange={(event) =>
                          updateField("name", event.target.value)
                        }
                        placeholder="e.g. Vitamin C Face Serum"
                        className={inputClass}
                      />
                    </label>

                    <label className={labelClass}>
                      Product slug
                      <input
                        value={form.slug}
                        onChange={(event) =>
                          updateField("slug", event.target.value)
                        }
                        placeholder="Auto-generated from product name"
                        className={inputClass}
                      />
                    </label>

                    <label className={labelClass}>
                      Category *
                      <input
                        required
                        minLength={2}
                        maxLength={80}
                        value={form.category}
                        onChange={(event) =>
                          updateField("category", event.target.value)
                        }
                        placeholder="e.g. Face Serum"
                        className={inputClass}
                      />
                    </label>

                    <label className={labelClass}>
                      Skin concern
                      <input
                        value={form.concern}
                        onChange={(event) =>
                          updateField("concern", event.target.value)
                        }
                        placeholder="e.g. Dark spots"
                        className={inputClass}
                      />
                    </label>

                    <label className={`${labelClass} sm:col-span-2`}>
                      Description *
                      <textarea
                        required
                        minLength={10}
                        maxLength={5000}
                        rows={4}
                        value={form.description}
                        onChange={(event) =>
                          updateField("description", event.target.value)
                        }
                        placeholder="Describe the product..."
                        className={inputClass}
                      />
                    </label>

                    <label className={`${labelClass} sm:col-span-2`}>
                      Ingredients
                      <textarea
                        rows={2}
                        value={form.ingredients}
                        onChange={(event) =>
                          updateField("ingredients", event.target.value)
                        }
                        placeholder="Vitamin C, Niacinamide, Hyaluronic Acid"
                        className={inputClass}
                      />
                      <span className="mt-1 block text-[10px] font-normal text-[#929c91]">
                        Separate ingredients with commas.
                      </span>
                    </label>
                  </div>
                </section>

                <div className="h-px bg-[#e9eee6]" />

                <section>
                  <h3 className="mb-3 text-sm font-bold text-[#20392e]">
                    Pricing and inventory
                  </h3>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <label className={labelClass}>
                      Selling price (₹)
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.price}
                        onChange={(event) =>
                          updateField("price", event.target.value)
                        }
                        placeholder="699"
                        className={inputClass}
                      />
                    </label>

                    <label className={labelClass}>
                      Original price (₹)
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.originalPrice}
                        onChange={(event) =>
                          updateField("originalPrice", event.target.value)
                        }
                        placeholder="999"
                        className={inputClass}
                      />
                    </label>

                    <label className={labelClass}>
                      Available stock
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={form.stock}
                        onChange={(event) =>
                          updateField("stock", event.target.value)
                        }
                        placeholder="50"
                        className={inputClass}
                      />
                    </label>

                    <label className={`${labelClass} sm:col-span-3`}>
                      Product badge
                      <input
                        maxLength={40}
                        value={form.badge}
                        onChange={(event) =>
                          updateField("badge", event.target.value)
                        }
                        placeholder="e.g. BESTSELLER or NEW"
                        className={inputClass}
                      />
                    </label>
                  </div>
                </section>

                <div className="h-px bg-[#e9eee6]" />

                <section>
                  <h3 className="mb-3 text-sm font-bold text-[#20392e]">
                    Product images
                  </h3>
                  <div className="space-y-4">
                    <label className={labelClass}>
                      Upload main product image
                      <span className="mt-1.5 flex min-h-12 items-center gap-3 rounded-xl border border-dashed border-[#bfd2bd] bg-[#f5f9f2] px-3 py-2.5 text-xs font-medium text-[#315b45]">
                        <UploadCloud size={19} className="shrink-0" />
                        <span className="min-w-0 flex-1">
                          Select a JPEG, PNG or WebP image
                          <span className="mt-0.5 block text-[10px] font-normal text-[#89968a]">
                            Maximum file size: 4 MB
                          </span>
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          disabled={uploading || saving}
                          onChange={(event) =>
                            void handleImageUpload(event)
                          }
                          className="sr-only"
                        />
                      </span>
                    </label>

                    {uploading && (
                      <div className="flex items-center gap-2 rounded-xl border border-[#dce9d9] bg-[#f3f8f0] px-4 py-3 text-xs font-semibold text-[#247744]">
                        <Loader2 size={16} className="animate-spin" />
                        Uploading image to Cloudinary...
                      </div>
                    )}

                    {uploadError && (
                      <p
                        role="alert"
                        className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
                      >
                        {uploadError}
                      </p>
                    )}

                    <label className={labelClass}>
                      Main image URL *
                      <input
                        required
                        type="url"
                        value={form.image}
                        onChange={(event) => {
                          updateField("image", event.target.value);
                          setUploadError("");
                        }}
                        placeholder="Uploaded Cloudinary URL appears here"
                        className={inputClass}
                      />
                    </label>

                    {form.image && (
                      <div className="flex items-center gap-3 rounded-xl border border-[#e5ebe2] bg-white p-3">
                        <div
                          className="h-16 w-16 shrink-0 rounded-lg border border-[#edf0e9] bg-contain bg-center bg-no-repeat"
                          style={imageStyle(form.image)}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#405447]">
                            Main image preview
                          </p>
                          <p className="mt-1 truncate text-[10px] text-[#929c91]">
                            {form.image}
                          </p>
                        </div>
                      </div>
                    )}

                    <label className={labelClass}>
                      Additional image URLs
                      <textarea
                        rows={3}
                        value={form.images}
                        onChange={(event) =>
                          updateField("images", event.target.value)
                        }
                        placeholder={"https://...\nhttps://..."}
                        className={inputClass}
                      />
                      <span className="mt-1 block text-[10px] font-normal text-[#929c91]">
                        One HTTPS image URL per line. Maximum 8 additional images.
                      </span>
                    </label>
                  </div>
                </section>

                <div className="h-px bg-[#e9eee6]" />

                <section>
                  <h3 className="mb-3 text-sm font-bold text-[#20392e]">
                    Publishing options
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#e5ebe2] bg-white p-4">
                      <input
                        type="checkbox"
                        checked={form.isFeatured}
                        onChange={(event) =>
                          updateField("isFeatured", event.target.checked)
                        }
                        className="h-4 w-4 accent-[#247744]"
                      />
                      <span>
                        <span className="block text-xs font-semibold text-[#405447]">
                          Featured product
                        </span>
                        <span className="mt-1 block text-[10px] text-[#929c91]">
                          Highlight this product in the store.
                        </span>
                      </span>
                    </label>

                    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#e5ebe2] bg-white p-4">
                      <input
                        type="checkbox"
                        checked={form.isActive}
                        onChange={(event) =>
                          updateField("isActive", event.target.checked)
                        }
                        className="h-4 w-4 accent-[#247744]"
                      />
                      <span>
                        <span className="block text-xs font-semibold text-[#405447]">
                          Publish product
                        </span>
                        <span className="mt-1 block text-[10px] text-[#929c91]">
                          Make this product visible in the storefront.
                        </span>
                      </span>
                    </label>
                  </div>
                  <p className="mt-3 text-[10px] leading-5 text-[#89968a]">
                    New products are inactive by default. Active products require a positive price and stock quantity.
                  </p>
                </section>

                <div className="sticky bottom-0 -mx-4 flex flex-col-reverse gap-2 border-t border-[#e9eee6] bg-[#fbfcf9]/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:bg-transparent sm:px-0 sm:pb-0">
                  <button
                    type="button"
                    onClick={closeModal}
                    disabled={saving || uploading}
                    className="min-h-11 rounded-full border border-[#dfe7dc] px-6 text-sm font-semibold text-[#536557] hover:bg-[#f1f5ef] disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || uploading}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#247744] px-7 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1d6037] disabled:cursor-wait disabled:opacity-60"
                  >
                    {(saving || uploading) && (
                      <Loader2 size={16} className="animate-spin" />
                    )}
                    {uploading
                      ? "Uploading..."
                      : saving
                        ? "Saving..."
                        : editingId
                          ? "Save changes"
                          : "Create product"}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
      </main>
    </AdminShell>
  );
}
