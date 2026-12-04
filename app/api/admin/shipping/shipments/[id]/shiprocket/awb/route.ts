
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

    return NextResponse.json(
      {
        success: true,
        awbCode: order.shipment?.awbCode || "",
        courierName: order.shipment?.courierName || "",
        shipmentId: order.shipment?.shipmentId || "",
        shiprocketOrderId:
          order.shipment?.shiprocketOrderId || "",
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
 * This creates an AWB. It does not request a pickup.
 */
export async function POST(
  request: NextRequest,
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

    if (order.shipment?.awbCode) {
      throw new AwbError(
        "An AWB has already been assigned to this shipment.",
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

    const shipmentId = Number(order.shipment?.shipmentId);

    if (
      !Number.isSafeInteger(shipmentId) ||
      shipmentId <= 0
    ) {
      throw new AwbError(
        "The saved Shiprocket shipment ID is invalid.",
        409
      );
    }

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

    const courierName = cleanString(
      responseData.courier_name,
      100
    );

    const assignmentStatus = Number(
      rawResponse.awb_assign_status ??
        nestedResponse.awb_assign_status
    );

    if (!awbCode) {
      const message =
        cleanString(responseData.message) ||
        cleanString(nestedResponse.message) ||
        cleanString(rawResponse.message) ||
        "Shiprocket did not assign an AWB. Check courier eligibility and the Shiprocket dashboard.";

      throw new AwbError(message, 409);
    }

    if (assignmentStatus === 0) {
      throw new AwbError(
        "Shiprocket did not confirm the AWB assignment. Check the Shiprocket dashboard before trying again.",
        409
      );
    }

    if (!courierName) {
      throw new AwbError(
        "Shiprocket returned an AWB without courier details. Check the Shiprocket dashboard before retrying.",
        502
      );
    }

    // Save the actual response from Shiprocket.
    // Do not mark the main order as SHIPPED here:
    // the courier has not necessarily collected the parcel.
    const shipment = order.shipment;

if (!shipment) {
  throw new AwbError(
    "Shiprocket shipment details are missing.",
    409
  );
}

shipment.courierName = courierName;
shipment.awbCode = awbCode;

shipment.events.push({
  status: "READY_TO_SHIP",
  message: `AWB ${awbCode} assigned to ${courierName}. Pickup has not yet been booked.`,
  source: "SHIPROCKET",
  occurredAt: new Date(),
});

    await order.save();

    return NextResponse.json(
      {
        success: true,
        message:
          "AWB assigned successfully. Pickup has not been booked.",
        awbCode,
        courierName,
        courierId,
        shipmentId: String(shipmentId),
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

    if (error instanceof ShiprocketError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.status, headers: noStore }
      );
    }

    console.error("Shiprocket AWB assignment error:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          "Unable to assign AWB. Check the Shiprocket dashboard before retrying, in case the remote assignment succeeded.",
      },
      { status: 502, headers: noStore }
    );
  }
}
