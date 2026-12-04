
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";

import { connectDB } from "@/lib/db";
import { requireCustomer } from "@/lib/auth";
import Order from "@/models/Order";
import Product from "@/models/Product";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const CANCELLABLE_ORDER_STATUSES = [
  "PLACED",
  "CONFIRMED",
  "PROCESSING",
] as const;

const BLOCKED_PICKUP_REQUEST_STATUSES = [
  "REQUESTING",
  "REQUESTED",
  "UNKNOWN",
] as const;

const BLOCKED_SHIPMENT_STATUSES = [
  "PICKUP_SCHEDULED",
  "PICKED_UP",
  "IN_TRANSIT",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "RTO",
  "EXCEPTION",
] as const;

const BLOCKED_ORDER_CREATION_STATUSES = [
  "CREATING",
  "CREATED",
  "UNKNOWN",
] as const;

const BLOCKED_AWB_ASSIGNMENT_STATUSES = [
  "ASSIGNING",
  "ASSIGNED",
  "UNKNOWN",
] as const;

type CancellationShipment = {
  provider?: string;
  shiprocketOrderId?: string;
  shiprocketOrderCreationStatus?: string;
  awbAssignmentStatus?: string;
  pickupRequestStatus?: string;
  status?: string;
};

function hasShiprocketFulfillmentStarted(
  shipment?: CancellationShipment | null
): boolean {
  if (!shipment) return false;

  return (
    shipment.provider === "SHIPROCKET" ||
    Boolean(shipment.shiprocketOrderId) ||
    BLOCKED_ORDER_CREATION_STATUSES.includes(
      shipment.shiprocketOrderCreationStatus as
        (typeof BLOCKED_ORDER_CREATION_STATUSES)[number]
    ) ||
    BLOCKED_AWB_ASSIGNMENT_STATUSES.includes(
      shipment.awbAssignmentStatus as
        (typeof BLOCKED_AWB_ASSIGNMENT_STATUSES)[number]
    ) ||
    BLOCKED_PICKUP_REQUEST_STATUSES.includes(
      shipment.pickupRequestStatus as
        (typeof BLOCKED_PICKUP_REQUEST_STATUSES)[number]
    ) ||
    BLOCKED_SHIPMENT_STATUSES.includes(
      shipment.status as
        (typeof BLOCKED_SHIPMENT_STATUSES)[number]
    )
  );
}

export async function PATCH(
  _request: NextRequest,
  context: RouteContext
) {
  let activeSession: mongoose.ClientSession | null = null;

  try {
    // 1. Authenticate customer
    const customer = await requireCustomer();

    if (!customer) {
      return NextResponse.json(
        {
          success: false,
          message: "Please login to cancel your order.",
        },
        { status: 401 }
      );
    }

    // 2. Validate order ID
    const { id } = await context.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid order ID.",
        },
        { status: 400 }
      );
    }

    await connectDB();

    // 3. Start MongoDB transaction
    const session = await mongoose.startSession();
    activeSession = session;

    let result: {
      orderId: string;
      orderStatus: string;
    } | null = null;

    await session.withTransaction(async () => {
      // 4. Find order belonging to logged-in customer
      const order = await Order.findOne({
        _id: id,
        user: customer.id,
      }).session(session);

      if (!order) {
        throw new Error("ORDER_NOT_FOUND");
      }

      // 5. Check current order status
      if (order.orderStatus === "CANCELLED") {
        throw new Error("ORDER_ALREADY_CANCELLED");
      }

      if (
        !CANCELLABLE_ORDER_STATUSES.includes(
          order.orderStatus as
            (typeof CANCELLABLE_ORDER_STATUSES)[number]
        )
      ) {
        throw new Error("ORDER_CANNOT_BE_CANCELLED");
      }

      // 6. Do not cancel an order already submitted
      // to Shiprocket or with an uncertain remote state.
      if (hasShiprocketFulfillmentStarted(order.shipment)) {
        throw new Error("SHIPROCKET_FULFILLMENT_LOCKED");
      }

      // 7. Restore product stock inside the transaction
      for (const item of order.items) {
        const product = await Product.findById(
          item.product
        ).session(session);

        if (!product) {
          throw new Error("PRODUCT_NOT_FOUND");
        }

        if (
          typeof product.stock !== "number" ||
          !Number.isFinite(item.quantity) ||
          item.quantity <= 0
        ) {
          throw new Error("INVALID_PRODUCT_STOCK");
        }

        product.stock += item.quantity;

        await product.save({ session });
      }

      // 8. Atomically cancel the order.
      // Recheck all Shiprocket states to protect against
      // a race with order creation, AWB assignment or pickup.
      const cancelledOrder = await Order.findOneAndUpdate(
        {
          _id: id,
          user: customer.id,

          orderStatus: {
            $in: [...CANCELLABLE_ORDER_STATUSES],
          },

          "shipment.provider": {
            $ne: "SHIPROCKET",
          },

          "shipment.shiprocketOrderId": {
            $in: ["", null],
          },

          "shipment.shiprocketOrderCreationStatus": {
            $nin: [...BLOCKED_ORDER_CREATION_STATUSES],
          },

          "shipment.awbAssignmentStatus": {
            $nin: [...BLOCKED_AWB_ASSIGNMENT_STATUSES],
          },

          "shipment.pickupRequestStatus": {
            $nin: [...BLOCKED_PICKUP_REQUEST_STATUSES],
          },

          "shipment.status": {
            $nin: [...BLOCKED_SHIPMENT_STATUSES],
          },
        },
        {
          $set: {
            orderStatus: "CANCELLED",
          },
        },
        {
          new: true,
          session,
          runValidators: true,
        }
      );

      if (!cancelledOrder) {
        throw new Error("SHIPROCKET_FULFILLMENT_LOCKED");
      }

      result = {
        orderId: String(cancelledOrder._id),
        orderStatus: cancelledOrder.orderStatus,
      };
    });

    // 9. Return success response
    return NextResponse.json(
      {
        success: true,
        message: "Your order has been cancelled successfully.",
        order: result,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error("Order cancellation error:", error);

    if (error instanceof Error) {
      switch (error.message) {
        case "ORDER_NOT_FOUND":
          return NextResponse.json(
            {
              success: false,
              message: "Order not found.",
            },
            { status: 404 }
          );

        case "ORDER_ALREADY_CANCELLED":
          return NextResponse.json(
            {
              success: false,
              message: "This order has already been cancelled.",
            },
            { status: 409 }
          );

        case "ORDER_CANNOT_BE_CANCELLED":
          return NextResponse.json(
            {
              success: false,
              message:
                "This order cannot be cancelled because it has already been shipped or delivered.",
            },
            { status: 400 }
          );

        case "SHIPROCKET_FULFILLMENT_LOCKED":
          return NextResponse.json(
            {
              success: false,
              message:
                "This order has been submitted to Shiprocket or its shipment state is being verified. Please contact the store for cancellation assistance.",
            },
            { status: 409 }
          );

        case "PRODUCT_NOT_FOUND":
          return NextResponse.json(
            {
              success: false,
              message:
                "A product in this order could not be found.",
            },
            { status: 404 }
          );

        case "INVALID_PRODUCT_STOCK":
          return NextResponse.json(
            {
              success: false,
              message: "Product stock information is invalid.",
            },
            { status: 500 }
          );
      }
    }

    return NextResponse.json(
      {
        success: false,
        message:
          "Unable to cancel your order. Please try again.",
      },
      { status: 500 }
    );
  } finally {
    if (activeSession) {
      await activeSession.endSession();
    }
  }
}
