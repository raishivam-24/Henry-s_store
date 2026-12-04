
import { NextRequest, NextResponse } from "next/server";

import { connectDB } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import Order from "@/models/Order";
import {
  ShiprocketError,
  shiprocketRequest,
} from "@/lib/shiprocket";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = {
  "Cache-Control": "no-store, max-age=0",
};

type RouteContext = {
  params: Promise<{ id: string }>;
};

type PickupRequestStatus =
  | "NOT_REQUESTED"
  | "REQUESTING"
  | "REQUESTED"
  | "FAILED"
  | "UNKNOWN";

class PickupError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "PickupError";
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function validId(value: string) {
  return /^[a-f\d]{24}$/i.test(value);
}

function cleanString(value: unknown, maxLength = 500) {
  return typeof value === "string"
    ? value.trim().slice(0, maxLength)
    : "";
}

function parseDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) {
    return null;
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

async function markPickupUnknown(
  orderId: string,
  message: string
) {
  await Order.updateOne(
    {
      _id: orderId,
      "shipment.pickupRequestStatus": "REQUESTING",
    },
    {
      $set: {
        "shipment.pickupRequestStatus": "UNKNOWN",
        "shipment.pickupRequestError": message,
      },
    }
  );
}

export async function POST(
  request: NextRequest,
  context: RouteContext
) {
  let orderId = "";
  let remoteRequestStarted = false;

  let responsePickupStatus:
    | PickupRequestStatus
    | undefined;

  try {
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json(
        {
          success: false,
          message: "Admin access required.",
        },
        { status: 401, headers: noStore }
      );
    }

    const { id } = await context.params;
    orderId = id;

    if (!validId(id)) {
      throw new PickupError("Invalid order ID.", 400);
    }

    const body: unknown = await request
      .json()
      .catch(() => null);

    if (!isRecord(body)) {
      throw new PickupError("Invalid request body.", 400);
    }

    if (Object.keys(body).some((key) => key !== "retry")) {
      throw new PickupError(
        "Only the retry field is accepted.",
        400
      );
    }

    if (
      body.retry !== undefined &&
      typeof body.retry !== "boolean"
    ) {
      throw new PickupError(
        "The retry field must be a boolean.",
        400
      );
    }

    const retry = body.retry === true;

    await connectDB();

    const order = await Order.findById(id);

    if (!order) {
      throw new PickupError("Order not found.", 404);
    }

    if (order.orderStatus !== "PROCESSING") {
      throw new PickupError(
        "The order must remain in Processing status before requesting pickup.",
        409
      );
    }

    const shipment = order.shipment;

    if (
      !shipment ||
      shipment.provider !== "SHIPROCKET" ||
      !shipment.shipmentId ||
      !shipment.awbCode
    ) {
      throw new PickupError(
        "Create the Shiprocket order and assign its AWB before requesting pickup.",
        409
      );
    }

    const currentStatus =
      shipment.pickupRequestStatus || "NOT_REQUESTED";

    responsePickupStatus = currentStatus;

    if (currentStatus === "REQUESTED") {
      return NextResponse.json(
        {
          success: true,
          alreadyRequested: true,
          message: "Pickup has already been requested.",
          pickupReference: shipment.pickupReference || "",
          pickupScheduledAt: shipment.pickupScheduledAt || null,
          pickupRequestStatus: currentStatus,
        },
        { status: 200, headers: noStore }
      );
    }

    if (
      currentStatus === "REQUESTING" ||
      currentStatus === "UNKNOWN"
    ) {
      throw new PickupError(
        "The previous pickup request has an uncertain result. Check the Shiprocket dashboard before attempting another request.",
        409
      );
    }

    if (currentStatus === "FAILED" && !retry) {
      throw new PickupError(
        "The previous pickup request failed. Use the explicit retry action to try again.",
        409
      );
    }

    if (retry && currentStatus !== "FAILED") {
      throw new PickupError(
        "A pickup retry is only allowed after a confirmed failed request.",
        409
      );
    }

    const claimedOrder = await Order.findOneAndUpdate(
      {
        _id: id,
        orderStatus: "PROCESSING",
        "shipment.provider": "SHIPROCKET",
        "shipment.awbCode": shipment.awbCode,
        ...(retry
          ? {
              "shipment.pickupRequestStatus": "FAILED",
            }
          : {
              "shipment.pickupRequestStatus": {
                $in: ["NOT_REQUESTED", null],
              },
            }),
      },
      {
        $set: {
          "shipment.pickupRequestStatus": "REQUESTING",
          "shipment.pickupRequestError": "",
        },
      },
      { new: true }
    );

    if (!claimedOrder?.shipment) {
      throw new PickupError(
        "Another pickup request may already be in progress. Refresh the order and check its pickup status.",
        409
      );
    }

    responsePickupStatus = "REQUESTING";

    const claimedShipment = claimedOrder.shipment;
    const shipmentId = Number(claimedShipment.shipmentId);

    if (
      !Number.isSafeInteger(shipmentId) ||
      shipmentId <= 0
    ) {
      claimedShipment.pickupRequestStatus = "FAILED";
      claimedShipment.pickupRequestError =
        "Invalid Shiprocket shipment ID.";

      await claimedOrder.save();

      responsePickupStatus = "FAILED";

      throw new PickupError(
        "The saved Shiprocket shipment ID is invalid.",
        409
      );
    }

    const payload: Record<string, unknown> = {
      shipment_id: [shipmentId],
    };

    if (retry) {
      payload.status = "retry";
    }

    remoteRequestStarted = true;

    const result = await shiprocketRequest<unknown>(
      "/courier/generate/pickup",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );

    if (!isRecord(result)) {
      responsePickupStatus = "UNKNOWN";

      await markPickupUnknown(
        id,
        "Shiprocket returned an unexpected pickup response. Verify the Shiprocket dashboard before retrying."
      );

      throw new PickupError(
        "Shiprocket returned an unexpected pickup response. Check the Shiprocket dashboard before retrying.",
        502
      );
    }

    const pickupStatus = Number(result.pickup_status);

    const responseData = isRecord(result.response)
      ? result.response
      : {};

    if (pickupStatus !== 1) {
      const failureMessage =
        cleanString(responseData.data) ||
        cleanString(responseData.message) ||
        cleanString(result.message) ||
        "Shiprocket could not confirm the pickup request.";

      claimedShipment.pickupRequestStatus = "FAILED";
      claimedShipment.pickupRequestError = failureMessage;

      await claimedOrder.save();

      responsePickupStatus = "FAILED";

      throw new PickupError(failureMessage, 502);
    }

    const scheduledAt = parseDate(
      responseData.pickup_scheduled_date
    );

    const pickupReference = cleanString(
      responseData.pickup_token_number,
      200
    );

    const successMessage =
      cleanString(responseData.data) ||
      "Shiprocket confirmed the pickup request.";

    claimedShipment.pickupRequestStatus = "REQUESTED";
    claimedShipment.pickupRequestError = "";
    claimedShipment.pickupRequestedAt = new Date();
    claimedShipment.pickupReference = pickupReference;
    claimedShipment.pickupScheduledAt = scheduledAt;

    claimedShipment.status = "PICKUP_SCHEDULED";

    claimedShipment.events.push({
      status: "PICKUP_SCHEDULED",
      message: successMessage,
      source: "SHIPROCKET",
      occurredAt: new Date(),
    });

    await claimedOrder.save();

    responsePickupStatus = "REQUESTED";

    return NextResponse.json(
      {
        success: true,
        message: "Shiprocket pickup request confirmed.",
        pickupRequestStatus: "REQUESTED",
        pickupReference,
        pickupScheduledAt: scheduledAt,
        shipmentStatus: claimedShipment.status,
      },
      { status: 200, headers: noStore }
    );
  } catch (error) {
    if (error instanceof PickupError) {
      return NextResponse.json(
        {
          success: false,
          ...(responsePickupStatus
            ? { pickupRequestStatus: responsePickupStatus }
            : {}),
          message: error.message,
        },
        { status: error.status, headers: noStore }
      );
    }

    if (error instanceof ShiprocketError) {
      if (remoteRequestStarted && orderId) {
        responsePickupStatus = "UNKNOWN";

        try {
          await markPickupUnknown(
            orderId,
            "The Shiprocket request result is uncertain. Check the Shiprocket dashboard before retrying."
          );
        } catch (saveError) {
          console.error(
            "Could not save uncertain pickup state:",
            saveError
          );
        }
      }

      return NextResponse.json(
        {
          success: false,
          ...(responsePickupStatus
            ? { pickupRequestStatus: responsePickupStatus }
            : {}),
          message: remoteRequestStarted
            ? "Shiprocket's pickup result could not be verified. Check the Shiprocket dashboard before retrying."
            : error.message,
        },
        { status: error.status, headers: noStore }
      );
    }

    console.error("Shiprocket pickup request error:", error);

    if (remoteRequestStarted && orderId) {
      responsePickupStatus = "UNKNOWN";

      try {
        await markPickupUnknown(
          orderId,
          "The pickup request result is uncertain. Verify Shiprocket before retrying."
        );
      } catch (saveError) {
        console.error(
          "Could not save uncertain pickup state:",
          saveError
        );
      }
    }

    return NextResponse.json(
      {
        success: false,
        ...(responsePickupStatus
          ? { pickupRequestStatus: responsePickupStatus }
          : {}),
        message: remoteRequestStarted
          ? "The pickup request result is uncertain. Verify the Shiprocket dashboard before retrying."
          : "Unable to request pickup.",
      },
      { status: 502, headers: noStore }
    );
  }
}
