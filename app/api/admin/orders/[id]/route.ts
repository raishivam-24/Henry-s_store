
import { NextResponse } from "next/server";
import mongoose from "mongoose";

import { connectDB } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import Order, { type IOrder } from "@/models/Order";
import Product from "@/models/Product";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = {
  "Cache-Control": "no-store, max-age=0",
};

type RouteContext = {
  params: Promise<{ id: string }>;
};

type OrderStatus = IOrder["orderStatus"];

const NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

const VALID_STATUSES = Object.keys(NEXT_STATUSES);

class OrderActionError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "OrderActionError";
    this.status = status;
  }
}

function validId(id: string) {
  return /^[a-f\d]{24}$/i.test(id);
}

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
        { success: false, message: "Invalid order ID." },
        { status: 400, headers: noStore }
      );
    }

    await connectDB();

    const order = await Order.findById(id)
      .populate("user", "name email phone")
      .lean();

    if (!order) {
      return NextResponse.json(
        { success: false, message: "Order not found." },
        { status: 404, headers: noStore }
      );
    }

    return NextResponse.json(
      { success: true, order },
      { status: 200, headers: noStore }
    );
  } catch (error) {
    console.error("Admin order detail error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load order details." },
      { status: 500, headers: noStore }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: RouteContext
) {
  let session: mongoose.ClientSession | null = null;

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
        { success: false, message: "Invalid order ID." },
        { status: 400, headers: noStore }
      );
    }

    const body: unknown = await request.json().catch(() => null);

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { success: false, message: "Invalid request body." },
        { status: 400, headers: noStore }
      );
    }

    const input = body as Record<string, unknown>;
    const allowedKeys = ["orderStatus", "paymentStatus"];

    if (Object.keys(input).some((key) => !allowedKeys.includes(key))) {
      return NextResponse.json(
        { success: false, message: "Unsupported order update field." },
        { status: 400, headers: noStore }
      );
    }

    const hasOrderStatus = input.orderStatus !== undefined;
    const markCodPaid = input.paymentStatus === "PAID";

    if (
      hasOrderStatus === markCodPaid ||
      (input.paymentStatus !== undefined && !markCodPaid)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Provide one valid order status update or mark eligible COD payment as paid.",
        },
        { status: 400, headers: noStore }
      );
    }

    let requestedStatus: OrderStatus | null = null;

    if (hasOrderStatus) {
      if (
        typeof input.orderStatus !== "string" ||
        !VALID_STATUSES.includes(input.orderStatus as OrderStatus)
      ) {
        return NextResponse.json(
          { success: false, message: "Invalid order status." },
          { status: 400, headers: noStore }
        );
      }

      requestedStatus = input.orderStatus as OrderStatus;
    }

    await connectDB();

    session = await mongoose.startSession();

    await session.withTransaction(async () => {
      const order = await Order.findById(id).session(session!);

      if (!order) {
        throw new OrderActionError("Order not found.", 404);
      }

      if (requestedStatus) {
        if (requestedStatus === order.orderStatus) {
          return;
        }

        const allowedNext = NEXT_STATUSES[order.orderStatus];

        if (!allowedNext.includes(requestedStatus)) {
          throw new OrderActionError(
            `This order cannot move from ${order.orderStatus} to ${requestedStatus}.`,
            409
          );
        }

        if (
          requestedStatus === "CANCELLED" &&
          order.paymentStatus === "PAID"
        ) {
          throw new OrderActionError(
            "A paid order cannot be cancelled through this action. A refund workflow is required.",
            409
          );
        }

        // Restore reserved stock only during the single transition to CANCELLED.
        if (requestedStatus === "CANCELLED") {
          for (const item of order.items) {
            const product = await Product.findById(item.product).session(session!);

            if (!product) {
              throw new OrderActionError(
                "A product linked to this order could not be found. Cancellation was not completed.",
                409
              );
            }

            const currentStock =
              typeof product.stock === "number" &&
              Number.isFinite(product.stock)
                ? product.stock
                : 0;

            product.stock = currentStock + item.quantity;

            await product.save({ session: session! });
          }
        }

        order.orderStatus = requestedStatus;
        await order.save({ session: session! });
        return;
      }

      // COD cash collection is manually confirmed only after delivery.
      if (order.paymentMethod !== "COD") {
        throw new OrderActionError(
          "Manual payment confirmation is only available for Cash on Delivery orders.",
          409
        );
      }

      if (order.orderStatus !== "DELIVERED") {
        throw new OrderActionError(
          "A COD order can only be marked paid after it is delivered.",
          409
        );
      }

      if (order.paymentStatus === "PAID") {
        return;
      }

      order.paymentStatus = "PAID";
      await order.save({ session: session! });
    });

    const updatedOrder = await Order.findById(id)
      .populate("user", "name email phone")
      .lean();

    if (!updatedOrder) {
      throw new OrderActionError("Order not found.", 404);
    }

    return NextResponse.json(
      {
        success: true,
        message: requestedStatus
          ? `Order status updated to ${requestedStatus}.`
          : "COD payment marked as paid.",
        order: updatedOrder,
      },
      { status: 200, headers: noStore }
    );
  } catch (error) {
    if (error instanceof OrderActionError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.status, headers: noStore }
      );
    }

    console.error("Admin order update error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to update this order." },
      { status: 500, headers: noStore }
    );
  } finally {
    if (session) {
      await session.endSession();
    }
  }
}
