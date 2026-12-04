
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";

import { connectDB } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import Order, {
  type IShipment,
  type ShipmentStatus,
} from "@/models/Order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = {
  "Cache-Control": "no-store, max-age=0",
};

type RouteContext = {
  params: Promise<{ id: string }>;
};

class ShipmentActionError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "ShipmentActionError";
    this.status = status;
  }
}

const NEXT_SHIPMENT_STATUSES: Partial<
  Record<ShipmentStatus, ShipmentStatus[]>
> = {
  READY_TO_SHIP: [
    "PICKUP_SCHEDULED",
    "PICKED_UP",
    "IN_TRANSIT",
    "CANCELLED",
    "EXCEPTION",
  ],
  PICKUP_SCHEDULED: [
    "PICKED_UP",
    "IN_TRANSIT",
    "CANCELLED",
    "EXCEPTION",
  ],
  PICKED_UP: [
    "IN_TRANSIT",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "RTO",
    "EXCEPTION",
  ],
  IN_TRANSIT: [
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "RTO",
    "EXCEPTION",
  ],
  OUT_FOR_DELIVERY: [
    "DELIVERED",
    "RTO",
    "EXCEPTION",
  ],
  EXCEPTION: [
    "IN_TRANSIT",
    "OUT_FOR_DELIVERY",
    "RTO",
    "CANCELLED",
  ],
};

const STATUS_MESSAGES: Record<ShipmentStatus, string> = {
  NOT_CREATED: "Shipment has not been created.",
  READY_TO_SHIP: "Shipment details recorded manually by admin.",
  PICKUP_SCHEDULED: "Courier pickup has been scheduled.",
  PICKED_UP: "Courier has picked up the parcel.",
  IN_TRANSIT: "Parcel is in transit.",
  OUT_FOR_DELIVERY: "Parcel is out for delivery.",
  DELIVERED: "Parcel has been delivered.",
  RTO: "Parcel is being returned to origin.",
  CANCELLED: "Shipment has been cancelled.",
  EXCEPTION: "A shipment exception has been recorded.",
};

function validId(value: string): boolean {
  return /^[a-f\d]{24}$/i.test(value);
}

function cleanString(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function validateTrackingUrl(value: unknown): string {
  if (value === undefined || value === null || value === "") {
    return "";
  }

  if (typeof value !== "string") {
    throw new ShipmentActionError("Invalid tracking URL.");
  }

  const trackingUrl = value.trim();

  if (trackingUrl.length > 1000) {
    throw new ShipmentActionError("Tracking URL is too long.");
  }

  try {
    const parsed = new URL(trackingUrl);

    if (parsed.protocol !== "https:") {
      throw new Error("HTTPS required");
    }

    return parsed.toString();
  } catch {
    throw new ShipmentActionError(
      "Enter a valid HTTPS tracking URL."
    );
  }
}

async function getUpdatedOrder(orderId: string) {
  return Order.findById(orderId)
    .populate("user", "name email phone")
    .lean();
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json(
        { success: false, message: "Admin access required." },
        { status: 401, headers: noStore }
      );
    }

    const { id } = await context.params;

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

    await connectDB();

    const order = await Order.findById(id);

    if (!order) {
      throw new ShipmentActionError("Order not found.", 404);
    }

    if (order.orderStatus === "CANCELLED") {
      throw new ShipmentActionError(
        "A cancelled order cannot be shipped.",
        409
      );
    }

    if (input.action === "create") {
      const allowedKeys = [
        "action",
        "courierName",
        "awbCode",
        "trackingUrl",
      ];

      if (
        Object.keys(input).some((key) => !allowedKeys.includes(key))
      ) {
        throw new ShipmentActionError(
          "Unsupported shipment field."
        );
      }

      if (order.orderStatus !== "PROCESSING") {
        throw new ShipmentActionError(
          "Move the order to Processing before recording shipment details.",
          409
        );
      }

      // Do not allow a manual shipment to overwrite a Shiprocket
      // order, including an order whose remote creation result
      // is still being checked or is uncertain.
      const creationStatus =
        order.shipment?.shiprocketOrderCreationStatus;

      if (
        order.shipment?.provider === "SHIPROCKET" ||
        Boolean(order.shipment?.shiprocketOrderId) ||
        creationStatus === "CREATING" ||
        creationStatus === "CREATED" ||
        creationStatus === "UNKNOWN"
      ) {
        throw new ShipmentActionError(
          "This order is reserved for Shiprocket or has an unresolved Shiprocket creation request. Check Shiprocket before recording a manual shipment.",
          409
        );
      }

      if (
        order.shipment &&
        order.shipment.status !== "NOT_CREATED"
      ) {
        throw new ShipmentActionError(
          "A shipment has already been recorded for this order.",
          409
        );
      }

      const courierName = cleanString(input.courierName, 100);
      const awbCode = cleanString(input.awbCode, 100);
      const trackingUrl = validateTrackingUrl(input.trackingUrl);

      if (courierName.length < 2) {
        throw new ShipmentActionError(
          "Enter a valid courier name."
        );
      }

      if (awbCode.length < 2) {
        throw new ShipmentActionError(
          "Enter a valid AWB or tracking number."
        );
      }

      const now = new Date();

      const shipment: IShipment = {
        provider: "MANUAL",
        status: "READY_TO_SHIP",
        courierName,
        awbCode,
        trackingUrl,
        shipmentId: "",
        pickupScheduledAt: null,
        events: [
          {
            status: "READY_TO_SHIP",
            message: STATUS_MESSAGES.READY_TO_SHIP,
            source: "MANUAL",
            occurredAt: now,
          },
        ],
      };

      order.shipment = shipment;
      await order.save();

      const updatedOrder = await getUpdatedOrder(id);

      return NextResponse.json(
        {
          success: true,
          message: "Manual shipment details recorded successfully.",
          order: updatedOrder,
        },
        { status: 200, headers: noStore }
      );
    }

    if (input.action === "update") {
      const allowedKeys = ["action", "status", "message"];

      if (
        Object.keys(input).some((key) => !allowedKeys.includes(key))
      ) {
        throw new ShipmentActionError(
          "Unsupported shipment update field."
        );
      }

      if (!order.shipment || order.shipment.status === "NOT_CREATED") {
        throw new ShipmentActionError(
          "Create shipment details before updating its status.",
          409
        );
      }

      if (order.shipment.provider !== "MANUAL") {
        throw new ShipmentActionError(
          "This shipment is provider-managed and cannot be manually updated.",
          409
        );
      }

      if (
        typeof input.status !== "string" ||
        !Object.prototype.hasOwnProperty.call(
          NEXT_SHIPMENT_STATUSES,
          order.shipment.status
        ) ||
        !NEXT_SHIPMENT_STATUSES[
          order.shipment.status
        ]?.includes(input.status as ShipmentStatus)
      ) {
        throw new ShipmentActionError(
          `Shipment cannot move from ${order.shipment.status} to ${String(input.status)}.`,
          409
        );
      }

      const nextStatus = input.status as ShipmentStatus;

      // Once the courier collects the parcel,
      // the main order status should become SHIPPED.
      const carrierHasCollectedParcel = [
        "PICKED_UP",
        "IN_TRANSIT",
        "OUT_FOR_DELIVERY",
      ].includes(nextStatus);

      if (
        carrierHasCollectedParcel &&
        order.orderStatus === "PROCESSING"
      ) {
        order.orderStatus = "SHIPPED";
      }

      // Transit updates require the order to be shipped.
      if (
        (nextStatus === "IN_TRANSIT" ||
          nextStatus === "OUT_FOR_DELIVERY") &&
        order.orderStatus !== "SHIPPED"
      ) {
        throw new ShipmentActionError(
          "The order must be marked Shipped before transit updates.",
          409
        );
      }

      // Delivery can only be recorded after shipment.
      if (nextStatus === "DELIVERED") {
        if (
          order.orderStatus !== "SHIPPED" &&
          order.orderStatus !== "DELIVERED"
        ) {
          throw new ShipmentActionError(
            "The order must be marked Shipped before it can be delivered.",
            409
          );
        }

        order.orderStatus = "DELIVERED";
      }

      const customMessage = cleanString(input.message, 300);

      order.shipment.status = nextStatus;

      if (nextStatus === "PICKUP_SCHEDULED") {
        order.shipment.pickupScheduledAt = new Date();
      }

      order.shipment.events.push({
        status: nextStatus,
        message: customMessage || STATUS_MESSAGES[nextStatus],
        source: "MANUAL",
        occurredAt: new Date(),
      });

      await order.save();

      const updatedOrder = await getUpdatedOrder(id);

      return NextResponse.json(
        {
          success: true,
          message: `Shipment status updated to ${nextStatus}.`,
          order: updatedOrder,
        },
        { status: 200, headers: noStore }
      );
    }

    throw new ShipmentActionError(
      "Action must be create or update."
    );
  } catch (error) {
    if (error instanceof ShipmentActionError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.status, headers: noStore }
      );
    }

    console.error("Admin shipment update error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to update shipment details.",
      },
      { status: 500, headers: noStore }
    );
  }
}
