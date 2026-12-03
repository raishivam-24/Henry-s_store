
import { NextResponse } from "next/server";
import mongoose, { type QueryFilter } from "mongoose";

import { connectDB } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import Order, { type IOrder } from "@/models/Order";
import User from "@/models/User";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = {
  "Cache-Control": "no-store, max-age=0",
};

const ORDER_STATUSES = [
  "PLACED",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
] as const;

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

    const limit = Math.min(50, Math.max(1, requestedLimit));
    const search = (url.searchParams.get("search") || "").trim().slice(0, 100);
    const status = (url.searchParams.get("status") || "all").toUpperCase();

    if (
      status !== "ALL" &&
      !ORDER_STATUSES.includes(status as (typeof ORDER_STATUSES)[number])
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid order status filter." },
        { status: 400, headers: noStore }
      );
    }

    const filter: QueryFilter<IOrder> = {};

    if (status !== "ALL") {
      filter.orderStatus = status as IOrder["orderStatus"];
    }

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const expression = new RegExp(escaped, "i");

      const matchingUsers = await User.find({
        role: "customer",
        $or: [
          { name: expression },
          { email: expression },
        ],
      })
        .select("_id")
        .limit(100)
        .lean();

      const searchConditions: QueryFilter<IOrder>[] = [
        { "shippingAddress.name": expression },
        { "shippingAddress.phone": expression },
      ];

      if (mongoose.Types.ObjectId.isValid(search)) {
        searchConditions.push({
          _id: new mongoose.Types.ObjectId(search),
        });
      }

      if (matchingUsers.length > 0) {
        searchConditions.push({
          user: {
            $in: matchingUsers.map((user) => user._id),
          },
        });
      }

      filter.$or = searchConditions;
    }

    const [
      orders,
      total,
      placed,
      confirmed,
      processing,
      shipped,
      delivered,
      cancelled,
    ] = await Promise.all([
      Order.find(filter)
        .select(
          "_id user items.name items.image items.quantity items.price shippingAddress.name shippingAddress.phone total paymentMethod paymentStatus orderStatus createdAt updatedAt"
        )
        .populate("user", "name email phone")
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      Order.countDocuments(filter),

      Order.countDocuments({ orderStatus: "PLACED" }),
      Order.countDocuments({ orderStatus: "CONFIRMED" }),
      Order.countDocuments({ orderStatus: "PROCESSING" }),
      Order.countDocuments({ orderStatus: "SHIPPED" }),
      Order.countDocuments({ orderStatus: "DELIVERED" }),
      Order.countDocuments({ orderStatus: "CANCELLED" }),
    ]);

    return NextResponse.json(
      {
        success: true,
        orders,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
        summary: {
          total: placed + confirmed + processing + shipped + delivered + cancelled,
          needsAction: placed + confirmed,
          processing,
          shipped,
          delivered,
          cancelled,
        },
      },
      { status: 200, headers: noStore }
    );
  } catch (error) {
    console.error("Admin orders list error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load orders." },
      { status: 500, headers: noStore }
    );
  }
}
