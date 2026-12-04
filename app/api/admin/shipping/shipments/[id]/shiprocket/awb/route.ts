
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

type AwbAssignmentStatus =
  | "NOT_ASSIGNED"
  | "ASSIGNING"
  | "ASSIGNED"
  | "FAILED"
  | "UNKNOWN";

class AwbError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "AwbError";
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

function cleanString(value: unknown, maxLength = 300) {
  return typeof value === "string"
    ? value.trim().slice(0, maxLength)
    : "";
}

async function getOrder(id: string) {
  if (!validId(id)) {
    throw new AwbError("Invalid order ID.", 400);
  }

  await connectDB();

  const order = await Order.findById(id);

  if (!order) {
    throw new AwbError("Order not found.", 404);
  }

  if (order.orderStatus !== "PROCESSING") {
    throw new AwbError(
      "The order must be in Processing status before assigning an AWB.",
      409
    );
  }

  const shipment = order.shipment;

  if (
    !shipment ||
    shipment.provider !== "SHIPROCKET" ||
    !shipment.shiprocketOrderId ||
    !shipment.shipmentId
  ) {
    throw new AwbError(
      "Create the Shiprocket order before assigning an AWB.",
      409
    );
  }

  return order;
}

async function markAwbUnknown(
  orderId: string,
  message: string
) {
  await Order.updateOne(
    {
      _id: orderId,
      "shipment.awbAssignmentStatus": "ASSIGNING",
      "shipment.awbCode": { $in: ["", null] },
    },
    {
      $set: {
        "shipment.awbAssignmentStatus": "UNKNOWN",
        "shipment.awbAssignmentError": message,
      },
    }
  );
}

async function markAwbFailed(
  orderId: string,
  message: string
) {
  await Order.updateOne(
    {
      _id: orderId,
      "shipment.awbAssignmentStatus": "ASSIGNING",
      "shipment.awbCode": { $in: ["", null] },
    },
    {
      $set: {
        "shipment.awbAssignmentStatus": "FAILED",
        "shipment.awbAssignmentError": message,
      },
    }
  );
}

/**
 * GET:
 * Retrieve the AWB already saved for this order.
 * This does not call an assignment API.
 */
export async function GET(
  _request: NextRequest,
  context: RouteContext
) {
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
    const order = await getOrder(id);
    const shipment = order.shipment;

    const awbAssignmentStatus: AwbAssignmentStatus =
      shipment?.awbCode
        ? "ASSIGNED"
        : shipment?.awbAssignmentStatus || "NOT_ASSIGNED";

    return NextResponse.json(
      {
        success: true,
        awbCode: shipment?.awbCode || "",
        courierName: shipment?.courierName || "",
        shipmentId: shipment?.shipmentId || "",
        shiprocketOrderId:
          shipment?.shiprocketOrderId || "",
        awbAssignmentStatus,
        awbAssignmentError:
          shipment?.awbAssignmentError || "",
      },
      { status: 200, headers: noStore }
    );
  } catch (error) {
    if (error instanceof AwbError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.status, headers: noStore }
      );
    }

    console.error("Shiprocket AWB details error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve AWB details.",
      },
      { status: 500, headers: noStore }
    );
  }
}

/**
 * POST:
 * Assign the selected courier to a Shiprocket shipment.
 *
 * An atomic lock prevents concurrent AWB assignments.
 * This action does not request a pickup.
 */
export async function POST(
  request: NextRequest,
  context: RouteContext
) {
  let orderId = "";
  let remoteRequestStarted = false;

  let responseAssignmentStatus:
    | AwbAssignmentStatus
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

    const order = await getOrder(id);
    const shipment = order.shipment;

    if (!shipment) {
      throw new AwbError(
        "Shiprocket shipment details are missing.",
        409
      );
    }

    if (shipment.awbCode) {
      responseAssignmentStatus = "ASSIGNED";

      throw new AwbError(
        "An AWB has already been assigned to this shipment. Refresh the order instead of assigning another one.",
        409
      );
    }

    const currentStatus =
      shipment.awbAssignmentStatus || "NOT_ASSIGNED";

    responseAssignmentStatus = currentStatus;

    if (currentStatus === "ASSIGNED") {
      throw new AwbError(
        "The shipment is already marked as assigned. Check the Shiprocket dashboard before taking another action.",
        409
      );
    }

    if (
      currentStatus === "ASSIGNING" ||
      currentStatus === "UNKNOWN"
    ) {
      throw new AwbError(
        "The previous AWB assignment result is uncertain. Check the Shiprocket dashboard before attempting another assignment. Automatic retry is disabled to prevent duplicate AWBs.",
        409
      );
    }

    const body: unknown = await request
      .json()
      .catch(() => null);

    if (!isRecord(body)) {
      throw new AwbError("Invalid request body.", 400);
    }

    if (Object.keys(body).some((key) => key !== "courierId")) {
      throw new AwbError(
        "Only courierId is accepted.",
        400
      );
    }

    const courierId = Number(body.courierId);

    if (
      !Number.isSafeInteger(courierId) ||
      courierId <= 0
    ) {
      throw new AwbError(
        "Select a valid courier.",
        400
      );
    }

    const shipmentId = Number(shipment.shipmentId);

    if (
      !Number.isSafeInteger(shipmentId) ||
      shipmentId <= 0
    ) {
      throw new AwbError(
        "The saved Shiprocket shipment ID is invalid.",
        409
      );
    }

    // Claim the AWB assignment atomically.
    // FAILED is included because a definite rejection can
    // be explicitly attempted again by an admin.
    const claimedOrder = await Order.findOneAndUpdate(
      {
        _id: id,
        orderStatus: "PROCESSING",
        "shipment.provider": "SHIPROCKET",
        "shipment.shiprocketOrderId": shipment.shiprocketOrderId,
        "shipment.shipmentId": shipment.shipmentId,
        "shipment.awbCode": { $in: ["", null] },
        "shipment.awbAssignmentStatus": {
          $in: ["NOT_ASSIGNED", "FAILED", null],
        },
      },
      {
        $set: {
          "shipment.awbAssignmentStatus": "ASSIGNING",
          "shipment.awbAssignmentStartedAt": new Date(),
          "shipment.awbAssignmentError": "",
        },
      },
      { new: true }
    );

    if (!claimedOrder?.shipment) {
      const latestOrder = await Order.findById(id).lean();
      const latestShipment = latestOrder?.shipment;

      if (latestShipment?.awbCode) {
        responseAssignmentStatus = "ASSIGNED";

        throw new AwbError(
          "An AWB has already been assigned. Refresh the order details.",
          409
        );
      }

      const latestStatus =
        latestShipment?.awbAssignmentStatus ||
        "NOT_ASSIGNED";

      if (
        latestStatus === "ASSIGNING" ||
        latestStatus === "UNKNOWN"
      ) {
        responseAssignmentStatus = latestStatus;

        throw new AwbError(
          "An AWB assignment is already in progress or has an uncertain result. Check the Shiprocket dashboard before trying again.",
          409
        );
      }

      throw new AwbError(
        "Another admin action changed this shipment. Refresh the order and try again.",
        409
      );
    }

    responseAssignmentStatus = "ASSIGNING";

    remoteRequestStarted = true;

    const rawResponse = await shiprocketRequest<unknown>(
      "/courier/assign/awb",
      {
        method: "POST",
        body: JSON.stringify({
          shipment_id: shipmentId,
          courier_id: courierId,
        }),
      }
    );

    if (!isRecord(rawResponse)) {
      responseAssignmentStatus = "UNKNOWN";

      await markAwbUnknown(
        id,
        "Shiprocket returned an unexpected AWB response. Verify the dashboard before retrying."
      );

      throw new AwbError(
        "Shiprocket returned an invalid AWB response. Check the Shiprocket dashboard before retrying.",
        502
      );
    }

    const nestedResponse = isRecord(rawResponse.response)
      ? rawResponse.response
      : rawResponse;

    const responseData = isRecord(nestedResponse.data)
      ? nestedResponse.data
      : nestedResponse;

    const awbCode = cleanString(
      responseData.awb_code,
      100
    );

    const returnedCourierName = cleanString(
      responseData.courier_name,
      100
    );

    const assignmentStatus = Number(
      rawResponse.awb_assign_status ??
        nestedResponse.awb_assign_status
    );

    // An explicit rejection with no AWB is safe to retry.
    if (!awbCode && assignmentStatus === 0) {
      const failureMessage =
        cleanString(responseData.message) ||
        cleanString(nestedResponse.message) ||
        cleanString(rawResponse.message) ||
        "Shiprocket rejected the AWB assignment.";

      await markAwbFailed(id, failureMessage);

      responseAssignmentStatus = "FAILED";

      throw new AwbError(failureMessage, 409);
    }

    // Missing AWB without an explicit rejection is ambiguous.
    // Do not permit another remote assignment automatically.
    if (!awbCode) {
      responseAssignmentStatus = "UNKNOWN";

      await markAwbUnknown(
        id,
        "Shiprocket did not return an AWB or a confirmed rejection. Verify the dashboard before retrying."
      );

      throw new AwbError(
        "Shiprocket did not return an AWB or a confirmed rejection. Check the Shiprocket dashboard before retrying.",
        502
      );
    }

    const courierName =
      returnedCourierName || "Shiprocket courier";

    const now = new Date();

    // Persist the remote AWB atomically. This also protects
    // against a second request if the browser loses the
    // response after this database update succeeds.
    const savedOrder = await Order.findOneAndUpdate(
      {
        _id: id,
        orderStatus: "PROCESSING",
        "shipment.provider": "SHIPROCKET",
        "shipment.awbAssignmentStatus": "ASSIGNING",
        "shipment.awbCode": { $in: ["", null] },
      },
      {
        $set: {
          "shipment.courierName": courierName,
          "shipment.awbCode": awbCode,
          "shipment.awbAssignmentStatus": "ASSIGNED",
          "shipment.awbAssignmentError": "",
        },
        $push: {
          "shipment.events": {
            status: "READY_TO_SHIP",
            message: `AWB ${awbCode} assigned to ${courierName}. Pickup has not yet been booked.`,
            source: "SHIPROCKET",
            occurredAt: now,
          },
        },
      },
      { new: true }
    );

    if (!savedOrder?.shipment) {
      responseAssignmentStatus = "UNKNOWN";

      await markAwbUnknown(
        id,
        "Shiprocket returned an AWB, but the local shipment record could not be confirmed. Verify the dashboard before retrying."
      );

      throw new AwbError(
        "Shiprocket returned an AWB, but the local shipment record could not be confirmed. Check the Shiprocket dashboard before taking another action.",
        502
      );
    }

    responseAssignmentStatus = "ASSIGNED";

    return NextResponse.json(
      {
        success: true,
        message:
          "AWB assigned successfully. Pickup has not been booked.",
        awbAssignmentStatus: "ASSIGNED",
        awbCode,
        courierName,
        courierId,
        shipmentId: String(shipmentId),
      },
      { status: 200, headers: noStore }
    );
  } catch (error) {
    if (remoteRequestStarted && orderId) {
      // The explicit FAILED state is retained. Any other
      // exception after the remote request began is uncertain.
      if (
        responseAssignmentStatus !== "FAILED" &&
        responseAssignmentStatus !== "ASSIGNED"
      ) {
        responseAssignmentStatus = "UNKNOWN";

        try {
          await markAwbUnknown(
            orderId,
            "The AWB assignment result is uncertain. Check the Shiprocket dashboard before retrying."
          );
        } catch (saveError) {
          console.error(
            "Could not save uncertain AWB state:",
            saveError
          );
        }
      }
    }

    if (error instanceof AwbError) {
      return NextResponse.json(
        {
          success: false,
          ...(responseAssignmentStatus
            ? {
                awbAssignmentStatus: responseAssignmentStatus,
              }
            : {}),
          message: error.message,
        },
        { status: error.status, headers: noStore }
      );
    }

    if (error instanceof ShiprocketError) {
      return NextResponse.json(
        {
          success: false,
          ...(responseAssignmentStatus
            ? {
                awbAssignmentStatus: responseAssignmentStatus,
              }
            : {}),
          message: remoteRequestStarted
            ? "Shiprocket's AWB assignment result could not be verified. Check the dashboard before retrying."
            : error.message,
        },
        { status: error.status, headers: noStore }
      );
    }

    console.error("Shiprocket AWB assignment error:", error);

    return NextResponse.json(
      {
        success: false,
        ...(responseAssignmentStatus
          ? {
              awbAssignmentStatus: responseAssignmentStatus,
            }
          : {}),
        message: remoteRequestStarted
          ? "The AWB assignment result is uncertain. Check the Shiprocket dashboard before retrying."
          : "Unable to assign an AWB.",
      },
      { status: 502, headers: noStore }
    );
  }
}
