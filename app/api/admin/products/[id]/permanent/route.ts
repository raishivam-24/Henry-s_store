import { NextResponse } from "next/server";
import mongoose from "mongoose";

import { connectDB } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

import Product from "@/models/Product";
import Order from "@/models/Order";
import Review from "@/models/Review";

export const runtime = "nodejs";

const noStore = {
  "Cache-Control": "no-store, max-age=0",
};

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function DELETE(
  _request: Request,
  { params }: RouteContext
) {
  try {
    // 1. Verify administrator access.
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json(
        {
          success: false,
          message: "Administrator access required.",
        },
        { status: 401, headers: noStore }
      );
    }

    // 2. Validate product ID.
    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid product ID.",
        },
        { status: 400, headers: noStore }
      );
    }

    await connectDB();

    // 3. Find the product.
    const product = await Product.findById(id)
      .select("_id name isActive")
      .lean();

    if (!product) {
      return NextResponse.json(
        {
          success: false,
          message: "Product not found.",
        },
        { status: 404, headers: noStore }
      );
    }

    // 4. Only archived products may be permanently deleted.
    if (product.isActive) {
      return NextResponse.json(
        {
          success: false,
          message: "Archive the product before permanently deleting it.",
        },
        { status: 409, headers: noStore }
      );
    }

    // 5. Check whether existing orders reference this product.
    const orderReferences = await Order.countDocuments({
      "items.product": product._id,
    });

    // 6. Check whether reviews reference this product.
    const reviewReferences = await Review.countDocuments({
      productId: product._id,
    });

    // 7. Preserve order and review history.
    if (orderReferences > 0 || reviewReferences > 0) {
      return NextResponse.json(
        {
          success: false,
          message:
            "This product cannot be permanently deleted because existing orders or reviews reference it.",
          references: {
            orders: orderReferences,
            reviews: reviewReferences,
          },
        },
        { status: 409, headers: noStore }
      );
    }

    // 8. Delete only if it is still inactive.
    // This protects against concurrent reactivation.
    const deletion = await Product.deleteOne({
      _id: product._id,
      isActive: false,
    });

    if (deletion.deletedCount !== 1) {
      return NextResponse.json(
        {
          success: false,
          message:
            "The product could not be deleted. It may have been modified. Refresh and try again.",
        },
        { status: 409, headers: noStore }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: `${product.name} was permanently deleted.`,
        deletedProduct: {
          id: String(product._id),
          name: product.name,
        },
      },
      { status: 200, headers: noStore }
    );
  } catch (error) {
    console.error("Permanent product deletion error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to permanently delete this product.",
      },
      { status: 500, headers: noStore }
    );
  }
}