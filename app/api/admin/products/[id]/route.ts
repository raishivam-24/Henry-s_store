import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import Product from "@/models/Product";
import { validateProductInput } from "@/lib/admin-products";

export const runtime = "nodejs";

const noStore = {
  "Cache-Control": "no-store, max-age=0",
};

type RouteContext = {
  params: Promise<{ id: string }>;
};

function validId(id: string): boolean {
  return /^[a-f\d]{24}$/i.test(id);
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

// GET /api/admin/products/:id
export async function GET(
  _request: Request,
  { params }: RouteContext
) {
  try {
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json(
        { success: false, message: "Admin access required." },
        { status: 401, headers: noStore }
      );
    }

    const { id } = await params;

    if (!validId(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid product ID." },
        { status: 400, headers: noStore }
      );
    }

    await connectDB();

    const product = await Product.findById(id).lean();

    if (!product) {
      return NextResponse.json(
        { success: false, message: "Product not found." },
        { status: 404, headers: noStore }
      );
    }

    return NextResponse.json(
      { success: true, product },
      { headers: noStore }
    );
  } catch (error) {
    console.error("Admin product detail error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load product." },
      { status: 500, headers: noStore }
    );
  }
}

// PATCH /api/admin/products/:id
export async function PATCH(
  request: Request,
  { params }: RouteContext
) {
  try {
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json(
        { success: false, message: "Admin access required." },
        { status: 401, headers: noStore }
      );
    }

    const { id } = await params;

    if (!validId(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid product ID." },
        { status: 400, headers: noStore }
      );
    }

    const body: unknown = await request.json().catch(() => null);
    const { data, errors } = validateProductInput(body, true);

    if (errors.length > 0) {
      return NextResponse.json(
        { success: false, message: "Product validation failed.", errors },
        { status: 400, headers: noStore }
      );
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json(
        { success: false, message: "No valid product fields were provided." },
        { status: 400, headers: noStore }
      );
    }

    await connectDB();

    const existing = await Product.findById(id);

    if (!existing) {
      return NextResponse.json(
        { success: false, message: "Product not found." },
        { status: 404, headers: noStore }
      );
    }

    // A product slug must remain unique across the catalogue.
    if (data.slug) {
      const duplicate = await Product.findOne({
        slug: data.slug,
        _id: { $ne: existing._id },
      })
        .select("_id")
        .lean();

      if (duplicate) {
        return NextResponse.json(
          { success: false, message: "A product with this slug already exists." },
          { status: 409, headers: noStore }
        );
      }
    }

    // An active storefront product must have a usable price and stock value.
    const finalPrice =
      data.price !== undefined ? data.price : existing.price;

    const finalStock =
      data.stock !== undefined ? data.stock : existing.stock;

    if (
      data.isActive === true &&
      (typeof finalPrice !== "number" ||
        finalPrice <= 0 ||
        typeof finalStock !== "number")
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Set a positive price and a stock quantity before activating this product.",
        },
        { status: 400, headers: noStore }
      );
    }

    const product = await Product.findByIdAndUpdate(
      id,
      { $set: data },
      {
        new: true,
        runValidators: true,
      }
    ).lean();

    return NextResponse.json(
      {
        success: true,
        message: "Product updated successfully.",
        product,
      },
      { headers: noStore }
    );
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { success: false, message: "A product with this slug already exists." },
        { status: 409, headers: noStore }
      );
    }

    console.error("Admin product update error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to update product." },
      { status: 500, headers: noStore }
    );
  }
}

// DELETE /api/admin/products/:id
// This archives the product instead of permanently deleting it.
export async function DELETE(
  _request: Request,
  { params }: RouteContext
) {
  try {
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json(
        { success: false, message: "Admin access required." },
        { status: 401, headers: noStore }
      );
    }

    const { id } = await params;

    if (!validId(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid product ID." },
        { status: 400, headers: noStore }
      );
    }

    await connectDB();

    const product = await Product.findByIdAndUpdate(
      id,
      { $set: { isActive: false } },
      { new: true, runValidators: true }
    ).lean();

    if (!product) {
      return NextResponse.json(
        { success: false, message: "Product not found." },
        { status: 404, headers: noStore }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Product archived successfully.",
        product,
      },
      { headers: noStore }
    );
  } catch (error) {
    console.error("Admin product archive error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to archive product." },
      { status: 500, headers: noStore }
    );
  }
}