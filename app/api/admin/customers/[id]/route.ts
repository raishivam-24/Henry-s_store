import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";

import { connectDB } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import User from "@/models/User";
import Order from "@/models/Order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

type CustomerOrderStats = {
  totalOrders: number;
  pendingOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  totalSpent: number;
  lastOrderAt: Date | null;
};

async function getCustomerId(context: RouteContext) {
  const { id } = await context.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return null;
  }

  return new mongoose.Types.ObjectId(id);
}

export async function GET(
  _request: NextRequest,
  context: RouteContext
) {
  try {
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json(
        { success: false, message: "Unauthorized access." },
        { status: 401 }
      );
    }

    await connectDB();

    const customerId = await getCustomerId(context);

    if (!customerId) {
      return NextResponse.json(
        { success: false, message: "Invalid customer ID." },
        { status: 400 }
      );
    }

    const customer = await User.findOne({
      _id: customerId,
      role: "customer",
    })
      .select(
        "_id name email phone addresses isBlocked blockedAt blockedReason createdAt updatedAt"
      )
      .lean();

    if (!customer) {
      return NextResponse.json(
        { success: false, message: "Customer not found." },
        { status: 404 }
      );
    }

    const [stats] = await Order.aggregate<CustomerOrderStats>([
      {
        $match: {
          user: customerId,
        },
      },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          pendingOrders: {
            $sum: {
              $cond: [
                {
                  $in: [
                    "$orderStatus",
                    ["PLACED", "CONFIRMED", "PROCESSING", "SHIPPED"],
                  ],
                },
                1,
                0,
              ],
            },
          },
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

    const orders = await Order.find({
      user: customerId,
    })
      .sort({ createdAt: -1 })
      .limit(10)
      .select(
        "_id items subtotal shippingFee total paymentMethod paymentStatus orderStatus createdAt"
      )
      .lean();

    return NextResponse.json(
      {
        success: true,
        customer: {
          _id: String(customer._id),
          name: customer.name,
          email: customer.email,
          phone: customer.phone || "",
          addresses: customer.addresses || [],
          isBlocked: customer.isBlocked === true,
          blockedAt: customer.blockedAt || null,
          blockedReason: customer.blockedReason || "",
          createdAt: customer.createdAt,
          updatedAt: customer.updatedAt,
        },
        stats: {
          totalOrders: stats?.totalOrders || 0,
          pendingOrders: stats?.pendingOrders || 0,
          deliveredOrders: stats?.deliveredOrders || 0,
          cancelledOrders: stats?.cancelledOrders || 0,
          totalSpent: stats?.totalSpent || 0,
          lastOrderAt: stats?.lastOrderAt || null,
        },
        orders: orders.map((order) => ({
          _id: String(order._id),
          items: order.items.map((item) => ({
            name: item.name,
            image: item.image,
            quantity: item.quantity,
            price: item.price,
          })),
          subtotal: order.subtotal,
          shippingFee: order.shippingFee,
          total: order.total,
          paymentMethod: order.paymentMethod,
          paymentStatus: order.paymentStatus,
          orderStatus: order.orderStatus,
          createdAt: order.createdAt,
        })),
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error("Admin customer details error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Could not fetch customer details.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json(
        { success: false, message: "Unauthorized access." },
        { status: 401 }
      );
    }

    await connectDB();

    const customerId = await getCustomerId(context);

    if (!customerId) {
      return NextResponse.json(
        { success: false, message: "Invalid customer ID." },
        { status: 400 }
      );
    }

    const body = await request.json();

    if (body.action !== "block" && body.action !== "unblock") {
      return NextResponse.json(
        {
          success: false,
          message: "Action must be block or unblock.",
        },
        { status: 400 }
      );
    }

    const shouldBlock = body.action === "block";

    const reason =
      typeof body.reason === "string"
        ? body.reason.trim().slice(0, 300)
        : "";

    const customer = await User.findOneAndUpdate(
      {
        _id: customerId,
        role: "customer",
      },
      {
        $set: {
          isBlocked: shouldBlock,
          blockedAt: shouldBlock ? new Date() : null,
          blockedReason: shouldBlock ? reason : "",
        },
      },
      {
        new: true,
        runValidators: true,
      }
    )
      .select("_id name email isBlocked blockedAt blockedReason")
      .lean();

    if (!customer) {
      return NextResponse.json(
        { success: false, message: "Customer not found." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: shouldBlock
          ? "Customer account blocked successfully."
          : "Customer account unblocked successfully.",
        customer: {
          _id: String(customer._id),
          name: customer.name,
          email: customer.email,
          isBlocked: customer.isBlocked === true,
          blockedAt: customer.blockedAt || null,
          blockedReason: customer.blockedReason || "",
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
    console.error("Admin customer status update error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Could not update customer status.",
      },
      { status: 500 }
    );
  }
}