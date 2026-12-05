import { NextRequest, NextResponse } from "next/server";
import mongoose, { type QueryFilter } from "mongoose";

import { connectDB } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import Product from "@/models/Product";
import Review, { type IReview } from "@/models/Review";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = {
  "Cache-Control": "no-store, max-age=0",
};

const REVIEW_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
type ReviewFilter = "ALL" | (typeof REVIEW_STATUSES)[number];

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json(
        { success: false, message: "Admin access required." },
        { status: 401, headers: noStore }
      );
    }

    await connectDB();

    const params = request.nextUrl.searchParams;
    const pageValue = Number(params.get("page") || 1);
    const limitValue = Number(params.get("limit") || 10);
    const page =
      Number.isInteger(pageValue) && pageValue > 0 ? pageValue : 1;
    const limit =
      Number.isInteger(limitValue) && limitValue > 0
        ? Math.min(limitValue, 50)
        : 10;
    const search = (params.get("search") || "").trim().slice(0, 100);
    const requestedStatus = (params.get("status") || "ALL").toUpperCase();

    if (
      requestedStatus !== "ALL" &&
      !REVIEW_STATUSES.includes(requestedStatus as (typeof REVIEW_STATUSES)[number])
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid review status filter." },
        { status: 400, headers: noStore }
      );
    }

    const filter: QueryFilter<IReview> = {};

    if (requestedStatus !== "ALL") {
      filter.status = requestedStatus.toLowerCase() as IReview["status"];
    }

    if (search) {
      const expression = new RegExp(escapeRegex(search), "i");
      const matchingProducts = await Product.find({
        name: expression,
      })
        .select("_id")
        .limit(100)
        .lean();

      const searchConditions: QueryFilter<IReview>[] = [
        { customerName: expression },
        { title: expression },
        { comment: expression },
      ];

      if (matchingProducts.length > 0) {
        searchConditions.push({
          productId: { $in: matchingProducts.map((product) => product._id) },
        });
      }

      if (mongoose.Types.ObjectId.isValid(search)) {
        searchConditions.push({
          _id: new mongoose.Types.ObjectId(search),
        });
      }

      filter.$or = searchConditions;
    }

    const [reviews, total, pending, approved, rejected] = await Promise.all([
      Review.find(filter)
        .select(
          "_id productId user customerName rating title comment images isVerifiedPurchase status createdAt updatedAt"
        )
        .populate("productId", "name slug image")
        .populate("user", "name email")
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Review.countDocuments(filter),
      Review.countDocuments({ status: "pending" }),
      Review.countDocuments({ status: "approved" }),
      Review.countDocuments({ status: "rejected" }),
    ]);

    return NextResponse.json(
      {
        success: true,
        reviews,
        summary: {
          total: pending + approved + rejected,
          pending,
          approved,
          rejected,
        },
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
      { status: 200, headers: noStore }
    );
  } catch (error) {
    console.error("Admin reviews list error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load reviews." },
      { status: 500, headers: noStore }
    );
  }
}
