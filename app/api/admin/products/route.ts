import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import type { QueryFilter } from "mongoose";
import { requireAdmin } from "@/lib/auth";
import Product, { type IProduct } from "@/models/Product";
import { validateProductInput } from "@/lib/admin-products";

export const runtime = "nodejs";

const noStore = {
  "Cache-Control": "no-store, max-age=0",
};

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

// GET /api/admin/products
export async function GET(request: Request) {
  try {
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json(
        { success: false, message: "Admin access required." },
        { status: 401, headers: noStore }
      );
    }

    await connectDB();

    const url = new URL(request.url);

    const page = Math.max(
      1,
      Number.parseInt(url.searchParams.get("page") || "1", 10) || 1
    );

    const requestedLimit =
      Number.parseInt(url.searchParams.get("limit") || "20", 10) || 20;

    const limit = Math.min(100, Math.max(1, requestedLimit));
    const search = (url.searchParams.get("search") || "").trim();
    const status = url.searchParams.get("status") || "all";

    const filter: QueryFilter<IProduct> = {};

    if (status === "active") {
      filter.isActive = true;
    } else if (status === "inactive") {
      filter.isActive = false;
    }

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const expression = new RegExp(escaped, "i");

      filter.$or = [
        { name: expression },
        { category: expression },
        { slug: expression },
      ];
    }

    const [products, total] = await Promise.all([
      Product.find(filter)
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      Product.countDocuments(filter),
    ]);

    return NextResponse.json(
      {
        success: true,
        products,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
      { headers: noStore }
    );
  } catch (error) {
    console.error("Admin product list error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load products." },
      { status: 500, headers: noStore }
    );
  }
}

// POST /api/admin/products
export async function POST(request: Request) {
  try {
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json(
        { success: false, message: "Admin access required." },
        { status: 401, headers: noStore }
      );
    }

    const body: unknown = await request.json().catch(() => null);
    const { data, errors } = validateProductInput(body);
if (
  data.isActive === true &&
  (
    typeof data.price !== "number" ||
    data.price <= 0 ||
    typeof data.stock !== "number"
  )
) {
  return NextResponse.json(
    {
      success: false,
      message: "Set a positive price and stock quantity before activating a product.",
    },
    { status: 400, headers: noStore }
  );
}
    if (errors.length > 0) {
      return NextResponse.json(
        { success: false, message: "Product validation failed.", errors },
        { status: 400, headers: noStore }
      );
    }

    await connectDB();

    if (data.slug) {
      const existing = await Product.findOne({ slug: data.slug })
        .select("_id")
        .lean();

      if (existing) {
        return NextResponse.json(
          { success: false, message: "A product with this slug already exists." },
          { status: 409, headers: noStore }
        );
      }
    }

    const product = await Product.create(data as IProduct);

    return NextResponse.json(
      {
        success: true,
        message: "Product created successfully.",
        product: product.toObject(),
      },
      { status: 201, headers: noStore }
    );
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { success: false, message: "A product with this slug already exists." },
        { status: 409, headers: noStore }
      );
    }

    console.error("Admin product creation error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to create product." },
      { status: 500, headers: noStore }
    );
  }
}