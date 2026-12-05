import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";

import { connectDB } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import Product from "@/models/Product";
import Review from "@/models/Review";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = {
  "Cache-Control": "no-store, max-age=0",
};

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(
  request: NextRequest,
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

    await connectDB();

    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid review ID." },
        { status: 400, headers: noStore }
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "Invalid JSON request body." },
        { status: 400, headers: noStore }
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { success: false, message: "Invalid review update." },
        { status: 400, headers: noStore }
      );
    }

    const status = (body as Record<string, unknown>).status;

    if (status !== "approved" && status !== "rejected") {
      return NextResponse.json(
        {
          success: false,
          message: "Review status must be approved or rejected.",
        },
        { status: 400, headers: noStore }
      );
    }

    const review = await Review.findByIdAndUpdate(
      id,
      { $set: { status } },
      { new: true, runValidators: true }
    ).select("_id productId customerName rating status updatedAt");

    if (!review) {
      return NextResponse.json(
        { success: false, message: "Review not found." },
        { status: 404, headers: noStore }
      );
    }

    // Keep catalogue ratings in sync with the reviews visible to customers.
    const [ratingStats] = await Review.aggregate<{
      total: number;
      average: number;
    }>([
      {
        $match: {
          productId: review.productId,
          status: "approved",
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          average: { $avg: "$rating" },
        },
      },
    ]);

    await Product.updateOne(
      { _id: review.productId },
      {
        $set: {
          reviewCount: ratingStats?.total ?? 0,
          rating: ratingStats
            ? Number(ratingStats.average.toFixed(1))
            : 0,
        },
      }
    );

    return NextResponse.json(
      {
        success: true,
        message:
          status === "approved"
            ? "Review approved successfully."
            : "Review rejected successfully.",
        review: {
          id: String(review._id),
          productId: String(review.productId),
          customerName: review.customerName,
          rating: review.rating,
          status: review.status,
          updatedAt: review.updatedAt,
        },
      },
      { status: 200, headers: noStore }
    );
  } catch (error) {
    console.error("Admin review update error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to update review." },
      { status: 500, headers: noStore }
    );
  }
}
