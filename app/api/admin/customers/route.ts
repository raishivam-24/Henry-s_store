import { NextRequest, NextResponse } from "next/server";
import mongoose, { type QueryFilter } from "mongoose";

import { connectDB } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import User, { type IUser } from "@/models/User";
import Order from "@/models/Order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PageCustomerStats = {
  _id: mongoose.Types.ObjectId;
  totalOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  totalSpent: number;
  lastOrderAt: Date | null;
};

type LifetimeStats = {
  _id: mongoose.Types.ObjectId;
  nonCancelledOrders: number;
  totalSpent: number;
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json(
        { success: false, message: "Unauthorized access." },
        { status: 401 }
      );
    }

    await connectDB();

    const params = request.nextUrl.searchParams;
    const search = (params.get("search") || "").trim().slice(0, 100);
    const status = params.get("status") || "all";

    const requestedPage = Number(params.get("page") || 1);
    const requestedLimit = Number(params.get("limit") || 10);

    const page =
      Number.isInteger(requestedPage) && requestedPage > 0
        ? requestedPage
        : 1;

    const limit =
      Number.isInteger(requestedLimit) && requestedLimit > 0
        ? Math.min(requestedLimit, 100)
        : 10;

    const filter: QueryFilter<IUser> = {
      role: "customer",
    };

    if (status === "blocked") {
      filter.isBlocked = true;
    } else if (status === "active") {
      filter.isBlocked = { $ne: true };
    }

    if (search) {
      const safeSearch = new RegExp(escapeRegex(search), "i");

      filter.$or = [
        { name: safeSearch },
        { email: safeSearch },
        { phone: safeSearch },
      ];
    }

    const currentMonth = new Date();
    currentMonth.setDate(1);
    currentMonth.setHours(0, 0, 0, 0);

    const [
      totalCustomers,
      blockedCustomers,
      newThisMonth,
      filteredTotal,
      customers,
      lifetimeStats,
    ] = await Promise.all([
      User.countDocuments({ role: "customer" }),
      User.countDocuments({
        role: "customer",
        isBlocked: true,
      }),
      User.countDocuments({
        role: "customer",
        createdAt: { $gte: currentMonth },
      }),
      User.countDocuments(filter),
      User.find(filter)
        .select("_id name email phone isBlocked blockedAt blockedReason createdAt")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Order.aggregate<LifetimeStats>([
        {
          $match: {
            orderStatus: { $ne: "CANCELLED" },
          },
        },
        {
          $group: {
            _id: "$user",
            nonCancelledOrders: { $sum: 1 },
            totalSpent: {
              $sum: {
                $cond: [
                  { $eq: ["$paymentStatus", "PAID"] },
                  "$total",
                  0,
                ],
              },
            },
          },
        },
      ]),
    ]);

    const customerIds = customers.map((customer) => customer._id);

    const pageStats = await Order.aggregate<PageCustomerStats>([
      {
        $match: {
          user: { $in: customerIds },
        },
      },
      {
        $group: {
          _id: "$user",
          totalOrders: { $sum: 1 },
          deliveredOrders: {
            $sum: {
              $cond: [{ $eq: ["$orderStatus", "DELIVERED"] }, 1, 0],
            },
          },
          cancelledOrders: {
            $sum: {
              $cond: [{ $eq: ["$orderStatus", "CANCELLED"] }, 1, 0],
            },
          },
          totalSpent: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$paymentStatus", "PAID"] },
                    { $ne: ["$orderStatus", "CANCELLED"] },
                  ],
                },
                "$total",
                0,
              ],
            },
          },
          lastOrderAt: { $max: "$createdAt" },
        },
      },
    ]);

    const statsMap = new Map(
      pageStats.map((item) => [String(item._id), item])
    );

    const formattedCustomers = customers.map((customer) => {
      const stats = statsMap.get(String(customer._id));

      return {
        _id: String(customer._id),
        name: customer.name,
        email: customer.email,
        phone: customer.phone || "",
        isBlocked: customer.isBlocked === true,
        blockedAt: customer.blockedAt || null,
        blockedReason: customer.blockedReason || "",
        createdAt: customer.createdAt,
        stats: {
          totalOrders: stats?.totalOrders || 0,
          deliveredOrders: stats?.deliveredOrders || 0,
          cancelledOrders: stats?.cancelledOrders || 0,
          totalSpent: stats?.totalSpent || 0,
          lastOrderAt: stats?.lastOrderAt || null,
        },
      };
    });

    const repeatCustomers = lifetimeStats.filter(
      (item) => item.nonCancelledOrders >= 2
    ).length;

    const totalSpent = lifetimeStats.reduce(
      (total, item) => total + (item.totalSpent || 0),
      0
    );

    return NextResponse.json(
      {
        success: true,
        customers: formattedCustomers,
        summary: {
          totalCustomers,
          blockedCustomers,
          activeCustomers: totalCustomers - blockedCustomers,
          newThisMonth,
          repeatCustomers,
          totalSpent,
        },
        pagination: {
          page,
          limit,
          total: filteredTotal,
          totalPages: Math.ceil(filteredTotal / limit),
        },
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error("Admin customers list error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Could not fetch customers.",
      },
      { status: 500 }
    );
  }
}