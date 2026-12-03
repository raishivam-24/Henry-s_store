"use client";

import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type ChangeEvent,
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

type ApiResult = {
  success?: boolean;
  message?: string;
  errors?: string[];
  products?: ProductRecord[];
  product?: ProductRecord;
  pagination?: Pagination;
  references?: {
    orders: number;
    reviews: number;
  };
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

export default function AdminProductsManager() {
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
  const [form, setForm] = useState<ProductForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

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
        throw new Error(result.message || "Unable to load products.");
      }

      setProducts(Array.isArray(result.products) ? result.products : []);

      if (result.pagination) {
        setPagination(result.pagination);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load products."
      );
    } finally {
      setLoading(false);
    }
  }, [pagination.page, status, appliedSearch]);

  useEffect(() => {
    void loadProducts();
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
  async function handleImageUpload(
  event: ChangeEvent<HTMLInputElement>
) {
  const input = event.currentTarget;
  const file = input.files?.[0];

  // Allow selecting the same file again after an upload failure.
  input.value = "";

  if (!file) return;

  setUploadError("");

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
  ];

  if (!allowedTypes.includes(file.type)) {
    setUploadError("Choose a JPEG, PNG or WebP image.");
    return;
  }

  if (file.size === 0 || file.size > 4 * 1024 * 1024) {
    setUploadError("Image must be larger than 0 and no more than 4 MB.");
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

    if (!response.ok || !result.success || !result.image?.url) {
      throw new Error(
        result.message || "Image upload failed. Please try again."
      );
    }

    // Insert Cloudinary's secure URL into the main image field.
    setForm((current) => ({
      ...current,
      image: result.image!.url,
    }));

    setUploadError("");
    setNotice("Product image uploaded successfully.");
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

  function openCreateModal() {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
    setError("");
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
      price: product.price === null ? "" : String(product.price),
      originalPrice:
        product.originalPrice === null
          ? ""
          : String(product.originalPrice),
      image: product.image || "",
      images: (product.images || []).join("\n"),
      stock: product.stock === null ? "" : String(product.stock),
      badge: product.badge || "",
      isFeatured: Boolean(product.isFeatured),
      isActive: Boolean(product.isActive),
    });

    setError("");
    setNotice("");
    setModalOpen(true);
  }

  function closeModal() {
    if (saving || uploading) return;

    setModalOpen(false);
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
  }

  function parseNumber(value: string, fieldName: string): number | null {
    if (!value.trim()) return null;

    const parsed = Number(value);

    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error(`${fieldName} must be a valid non-negative number.`);
    }

    return parsed;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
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

      if (form.isActive && (price === null || price <= 0 || stock === null)) {
        throw new Error(
          "Enter a positive price and stock quantity before activating this product."
        );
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
        ...(form.slug.trim() ? { slug: form.slug.trim() } : {}),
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
        const details = result.errors?.join(" ");
        throw new Error(details || result.message || "Could not save product.");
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
        err instanceof Error ? err.message : "Could not save product."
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
        throw new Error(result.message || "Could not archive product.");
      }

      setNotice(`${product.name} was archived.`);
      await loadProducts();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not archive product."
      );
    } finally {
      setBusyId(null);
    }
  }
async function permanentlyDeleteProduct(product: ProductRecord) {
  // Require the exact product name as confirmation.
  const confirmation = window.prompt(
    `WARNING: This action cannot be undone.\n\n` +
    `Type "${product.name}" to permanently delete this product.`
  );

  if (confirmation === null) return;

  if (confirmation.trim() !== product.name) {
    setError("Product name did not match. Nothing was deleted.");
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
      let message = result.message || "Permanent deletion failed.";

      if (result.references) {
        message +=
          ` Orders referencing product: ${result.references.orders}.` +
          ` Reviews referencing product: ${result.references.reviews}.`;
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
    setPagination((current) => ({ ...current, page: 1 }));
    setAppliedSearch(searchDraft.trim());
  }

  function changeStatus(nextStatus: StatusFilter) {
    setStatus(nextStatus);
    setPagination((current) => ({ ...current, page: 1 }));
  }

  function changePage(nextPage: number) {
    setPagination((current) => ({
      ...current,
      page: Math.max(1, Math.min(current.totalPages, nextPage)),
    }));
  }

  const activeOnPage = products.filter((item) => item.isActive).length;
  const inactiveOnPage = products.length - activeOnPage;

  const inputClass =
    "mt-1.5 w-full rounded-xl border border-[#dfe7dc] bg-white px-3.5 py-3 text-sm text-[#263b32] outline-none transition placeholder:text-[#a0aaa0] focus:border-[#398d7d] focus:ring-4 focus:ring-[#398d7d]/10";

  const labelClass =
    "text-xs font-semibold text-[#405447]";

  return (
    <main className="min-h-screen bg-[#f7f8f2] px-3 py-6 sm:px-5 lg:px-8">
      <div className="mx-auto max-w-[1450px]">
        {/* Heading */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#398878]">
              Catalogue management
            </p>

            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#20392e] sm:text-3xl">
              Products
            </h1>

            <p className="mt-1 text-sm text-[#788478]">
              Create, edit and manage your store inventory.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#247744] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1d6037]"
          >
            <Plus size={17} />
            Add product
          </button>
        </div>

        {/* Feedback */}
        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            <span>{error}</span>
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
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice("")}
              aria-label="Dismiss message"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Summary cards */}
        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#e6ebe2] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[#788478]">Matching products</p>
              <Package size={19} className="text-[#247744]" />
            </div>
            <p className="mt-3 text-2xl font-bold text-[#20392e]">
              {pagination.total}
            </p>
            <p className="mt-1 text-[10px] text-[#929c91]">
              Based on current search and filter
            </p>
          </div>

          <div className="rounded-2xl border border-[#e6ebe2] bg-white p-4 shadow-sm">
            <p className="text-xs text-[#788478]">Active on this page</p>
            <p className="mt-3 text-2xl font-bold text-[#247744]">
              {activeOnPage}
            </p>
            <p className="mt-1 text-[10px] text-[#929c91]">
              Published in the storefront
            </p>
          </div>

          <div className="rounded-2xl border border-[#e6ebe2] bg-white p-4 shadow-sm">
            <p className="text-xs text-[#788478]">Inactive on this page</p>
            <p className="mt-3 text-2xl font-bold text-amber-700">
              {inactiveOnPage}
            </p>
            <p className="mt-1 text-[10px] text-[#929c91]">
              Hidden from the storefront
            </p>
          </div>
        </div>

        {/* Search and filters */}
        <section className="mb-5 rounded-2xl border border-[#e6ebe2] bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <form
              onSubmit={handleSearch}
              className="flex w-full gap-2 lg:max-w-xl"
            >
              <div className="relative flex-1">
                <Search
                  size={17}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#89968a]"
                />
                <input
                  value={searchDraft}
                  onChange={(event) => setSearchDraft(event.target.value)}
                  placeholder="Search product name, category or slug..."
                  aria-label="Search products"
                  className="h-11 w-full rounded-full border border-[#e1e8df] bg-[#fafbf8] pl-10 pr-4 text-sm outline-none focus:border-[#398d7d] focus:ring-4 focus:ring-[#398d7d]/10"
                />
              </div>

              <button
                type="submit"
                className="rounded-full bg-[#20392e] px-5 text-sm font-semibold text-white hover:bg-[#315541]"
              >
                Search
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {(["all", "active", "inactive"] as StatusFilter[]).map(
                (value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => changeStatus(value)}
                    aria-pressed={status === value}
                    className={`rounded-full px-4 py-2.5 text-xs font-semibold capitalize transition ${
                      status === value
                        ? "bg-[#247744] text-white"
                        : "bg-[#f1f5ef] text-[#536557] hover:bg-[#e7eee4]"
                    }`}
                  >
                    {value === "all" ? "All products" : value}
                  </button>
                )
              )}

              <button
                type="button"
                onClick={() => void loadProducts()}
                disabled={loading}
                aria-label="Refresh products"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#e1e8df] text-[#536557] hover:bg-[#f1f5ef] disabled:opacity-50"
              >
                <RefreshCw
                  size={15}
                  className={loading ? "animate-spin" : ""}
                />
              </button>
            </div>
          </div>
        </section>

        {/* Product table */}
        <section className="overflow-hidden rounded-2xl border border-[#e6ebe2] bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#edf0e9] px-4 py-4 sm:px-5">
            <h2 className="text-sm font-bold text-[#20392e]">
              Product catalogue
            </h2>
            <p className="text-[11px] text-[#89968a]">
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
            <div className="flex min-h-64 flex-col items-center justify-center px-5 text-center">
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
                className="mt-4 rounded-full bg-[#247744] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1d6037]"
              >
                Add product
              </button>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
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
                      <tr key={product._id} className="hover:bg-[#fbfcfa]">
                        <td className="px-5 py-4">
                          <div className="flex min-w-0 items-center gap-3">
                            <div
                              className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#edf0e9] bg-[#f1f3ed] bg-contain bg-center bg-no-repeat"
                              style={
                                product.image
                                  ? {
                                      backgroundImage: `url(${JSON.stringify(
                                        product.image
                                      ).slice(1, -1)})`,
                                    }
                                  : undefined
                              }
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
                                <span className="mt-1 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-semibold text-amber-700">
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
                                    ₹{product.originalPrice.toLocaleString(
                                      "en-IN"
                                    )}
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
  <div className="flex justify-end gap-2">
    {/* Edit */}
    <button
      type="button"
      onClick={() => openEditModal(product)}
      disabled={busyId === product._id}
      aria-label={`Edit ${product.name}`}
      className="flex h-9 w-9 items-center justify-center rounded-full border border-[#e5ebe2] text-[#536557] transition hover:border-[#b8d1b8] hover:bg-[#f0f5ed] hover:text-[#247744] disabled:opacity-50"
    >
      <Edit3 size={15} />
    </button>

    {/* Active products can only be archived */}
    {product.isActive ? (
      <button
        type="button"
        onClick={() => void archiveProduct(product)}
        disabled={busyId === product._id}
        aria-label={`Archive ${product.name}`}
        className="flex h-9 w-9 items-center justify-center rounded-full border border-[#f0e2df] text-red-600 transition hover:bg-red-50 disabled:opacity-50"
      >
        {busyId === product._id ? (
          <Loader2 size={15} className="animate-spin" />
        ) : (
          <Archive size={15} />
        )}
      </button>
    ) : (
      /* Inactive products can be permanently deleted */
      <button
        type="button"
        onClick={() => void permanentlyDeleteProduct(product)}
        disabled={busyId === product._id}
        aria-label={`Permanently delete ${product.name}`}
        title="Permanently delete"
        className="flex h-9 w-9 items-center justify-center rounded-full border border-red-200 text-red-600 transition hover:bg-red-50 disabled:opacity-50"
      >
        {busyId === product._id ? (
          <Loader2 size={15} className="animate-spin" />
        ) : (
          <Trash2 size={15} />
        )}
      </button>
    )}
  </div>
</td>

                        
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#edf0e9] px-4 py-4 sm:px-5">
                <p className="text-[11px] text-[#89968a]">
                  Page {pagination.page} of {Math.max(1, pagination.totalPages)}
                </p>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => changePage(pagination.page - 1)}
                    disabled={pagination.page <= 1 || loading}
                    className="flex h-9 items-center gap-1 rounded-full border border-[#e1e8df] px-3 text-xs font-semibold text-[#536557] hover:bg-[#f1f5ef] disabled:cursor-not-allowed disabled:opacity-40"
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
                    className="flex h-9 items-center gap-1 rounded-full border border-[#e1e8df] px-3 text-xs font-semibold text-[#536557] hover:bg-[#f1f5ef] disabled:cursor-not-allowed disabled:opacity-40"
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

      {/* Create / edit modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-end justify-center bg-[#14251b]/55 p-0 backdrop-blur-sm sm:items-center sm:p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-form-title"
            className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl bg-[#fbfcf9] shadow-2xl sm:rounded-3xl"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#e9eee6] bg-white/95 px-5 py-4 backdrop-blur sm:px-7">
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

            <form onSubmit={handleSubmit} className="space-y-6 p-5 sm:p-7">
              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
                >
                  {error}
                </div>
              )}

              {/* Basic information */}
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

              {/* Pricing and inventory */}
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

              {/* Images */}
              <section>
                <h3 className="mb-3 text-sm font-bold text-[#20392e]">
                  Product images
                </h3>
                <div className="space-y-4">
  <label className={labelClass}>
    Upload main product image

    <input
      type="file"
      accept="image/jpeg,image/png,image/webp"
      disabled={uploading || saving}
      onChange={(event) => void handleImageUpload(event)}
      className={`${inputClass} file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-[#eaf2e7] file:px-4 file:py-2 file:text-xs file:font-semibold file:text-[#247744]`}
    />

    <span className="mt-1 block text-[10px] font-normal text-[#929c91]">
      JPEG, PNG or WebP. Maximum file size: 4 MB.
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
        style={{
          backgroundImage: `url(${JSON.stringify(
            form.image
          ).slice(1, -1)})`,
        }}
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

              {/* Publishing options */}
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
                  New products are kept inactive by default. An active product
                  requires a positive price and a stock quantity.
                </p>
              </section>

              {/* Form actions */}
              <div className="flex flex-col-reverse gap-3 border-t border-[#e9eee6] pt-5 sm:flex-row sm:justify-end">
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
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#247744] px-7 text-sm font-semibold text-white shadow-sm hover:bg-[#1d6037] disabled:cursor-wait disabled:opacity-60"
                >
                  {saving && <Loader2 size={16} className="animate-spin" />}
                  {saving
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
  );
}