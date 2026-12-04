
import { NextRequest, NextResponse } from "next/server";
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

const ACTIVE_SHIPMENT_STATUSES = [
  "READY_TO_SHIP",
  "PICKUP_SCHEDULED",
  "PICKED_UP",
  "IN_TRANSIT",
  "OUT_FOR_DELIVERY",
  "EXCEPTION",
] as const;

const RELEVANT_ORDER_STATUSES = [
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
] as const;

type ShipmentFilter =
  | "ALL"
  | "NEEDS_SHIPMENT"
  | "ACTIVE"
  | "DELIVERED";

function escapeRegex(value: string): string {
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
    const requestedPage = Number(params.get("page") || 1);
    const requestedLimit = Number(params.get("limit") || 10);

    const page =
      Number.isInteger(requestedPage) && requestedPage > 0
        ? requestedPage
        : 1;

    const limit =
      Number.isInteger(requestedLimit) && requestedLimit > 0
        ? Math.min(requestedLimit, 50)
        : 10;

    const search = (params.get("search") || "").trim().slice(0, 100);
    const requestedFilter = (
      params.get("status") || "ALL"
    ).toUpperCase() as ShipmentFilter;

    const validFilters: ShipmentFilter[] = [
      "ALL",
      "NEEDS_SHIPMENT",
      "ACTIVE",
      "DELIVERED",
    ];

    if (!validFilters.includes(requestedFilter)) {
      return NextResponse.json(
        { success: false, message: "Invalid shipment filter." },
        { status: 400, headers: noStore }
      );
    }

    const conditions: QueryFilter<IOrder>[] = [];

    if (requestedFilter === "NEEDS_SHIPMENT") {
      conditions.push({
        orderStatus: "PROCESSING",
        $or: [
          { "shipment.status": "NOT_CREATED" },
          { "shipment.status": { $exists: false } },
        ],
      });
    } else if (requestedFilter === "ACTIVE") {
      conditions.push({
        "shipment.status": {
          $in: [...ACTIVE_SHIPMENT_STATUSES],
        },
      });
    } else if (requestedFilter === "DELIVERED") {
      conditions.push({
        "shipment.status": "DELIVERED",
      });
    } else {
      conditions.push({
        orderStatus: {
          $in: [...RELEVANT_ORDER_STATUSES],
        },
      });
    }

    if (search) {
      const expression = new RegExp(escapeRegex(search), "i");

      const matchingUsers = await User.find({
        role: "customer",
        $or: [
          { name: expression },
          { email: expression },
          { phone: expression },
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

      conditions.push({ $or: searchConditions });
    }

    const filter: QueryFilter<IOrder> = {
      $and: conditions,
    };

    const eligibleOrders: QueryFilter<IOrder> = {
      orderStatus: { $in: [...RELEVANT_ORDER_STATUSES] },
    };

    const [
      orders,
      total,
      needsShipment,
      activeShipments,
      deliveredShipments,
    ] = await Promise.all([
      Order.find(filter)
        .select(
          "_id user items.name items.quantity shippingAddress total paymentMethod paymentStatus orderStatus shipment createdAt updatedAt"
        )
        .populate("user", "name email phone")
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      Order.countDocuments(filter),

      Order.countDocuments({
        orderStatus: "PROCESSING",
        $or: [
          { "shipment.status": "NOT_CREATED" },
          { "shipment.status": { $exists: false } },
        ],
      }),

      Order.countDocuments({
        ...eligibleOrders,
        "shipment.status": {
          $in: [...ACTIVE_SHIPMENT_STATUSES],
        },
      }),

      Order.countDocuments({
        ...eligibleOrders,
        "shipment.status": "DELIVERED",
      }),
    ]);

    const formattedOrders = orders.map((order) => ({
      ...order,
      _id: String(order._id),
      shipment: order.shipment || {
        provider: "MANUAL" as const,
        status: "NOT_CREATED" as const,
        courierName: "",
        awbCode: "",
        trackingUrl: "",
        shipmentId: "",
        pickupScheduledAt: null,
        events: [],
      },
    }));

    return NextResponse.json(
      {
        success: true,
        orders: formattedOrders,
        summary: {
          needsShipment,
          activeShipments,
          deliveredShipments,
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
    console.error("Admin shipments list error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to load shipment records.",
      },
      { status: 500, headers: noStore }
    );
  }
}
