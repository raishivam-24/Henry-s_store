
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

type ManifestStatus =
  | "NOT_GENERATED"
  | "GENERATING"
  | "GENERATED"
  | "FAILED"
  | "UNKNOWN";

class ManifestError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "ManifestError";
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

function validManifestUrl(value: unknown): string {
  const raw = cleanString(value, 1000);

  if (!raw) return "";

  try {
    const parsed = new URL(raw);

    if (parsed.protocol !== "https:") {
      return "";
    }

    return parsed.toString();
  } catch {
    return "";
  }
}

async function markManifestUnknown(
  orderId: string,
  message: string
) {
  await Order.updateOne(
    {
      _id: orderId,
      "shipment.manifestStatus": "GENERATING",
    },
    {
      $set: {
        "shipment.manifestStatus": "UNKNOWN",
        "shipment.manifestError": message,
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

  let responseManifestStatus:
    | ManifestStatus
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
      throw new ManifestError("Invalid order ID.", 400);
    }

    const body: unknown = await request
      .json()
      .catch(() => null);

    if (!isRecord(body)) {
      throw new ManifestError("Invalid request body.", 400);
    }

    if (Object.keys(body).some((key) => key !== "retry")) {
      throw new ManifestError(
        "Only the retry field is accepted.",
        400
      );
    }

    if (
      body.retry !== undefined &&
      typeof body.retry !== "boolean"
    ) {
      throw new ManifestError(
        "The retry field must be a boolean.",
        400
      );
    }

    const retry = body.retry === true;

    await connectDB();

    const order = await Order.findById(id);

    if (!order) {
      throw new ManifestError("Order not found.", 404);
    }

    if (order.orderStatus !== "PROCESSING") {
      throw new ManifestError(
        "The order must remain in Processing status until the courier collects the parcel.",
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
      throw new ManifestError(
        "A Shiprocket shipment with an assigned AWB is required.",
        409
      );
    }

    if (shipment.pickupRequestStatus !== "REQUESTED") {
      throw new ManifestError(
        "Shiprocket must confirm the pickup request before generating the manifest.",
        409
      );
    }

    const currentStatus =
      shipment.manifestStatus || "NOT_GENERATED";

    responseManifestStatus = currentStatus;

    if (
      currentStatus === "GENERATED" &&
      shipment.manifestUrl
    ) {
      return NextResponse.json(
        {
          success: true,
          alreadyGenerated: true,
          message: "The manifest has already been generated.",
          manifestStatus: "GENERATED",
          manifestUrl: shipment.manifestUrl,
          manifestGeneratedAt:
            shipment.manifestGeneratedAt || null,
        },
        { status: 200, headers: noStore }
      );
    }

    if (
      currentStatus === "GENERATING" ||
      currentStatus === "UNKNOWN"
    ) {
      throw new ManifestError(
        "The previous manifest request has an uncertain result. Check the Shiprocket dashboard before trying again.",
        409
      );
    }

    if (currentStatus === "FAILED" && !retry) {
      throw new ManifestError(
        "The previous manifest request failed. Use the retry action to try again.",
        409
      );
    }

    if (retry && currentStatus !== "FAILED") {
      throw new ManifestError(
        "A manifest retry is only allowed after a confirmed failed request.",
        409
      );
    }

    const claimedOrder = await Order.findOneAndUpdate(
      {
        _id: id,
        orderStatus: "PROCESSING",
        "shipment.provider": "SHIPROCKET",
        "shipment.awbCode": shipment.awbCode,
        "shipment.pickupRequestStatus": "REQUESTED",
        ...(retry
          ? {
              "shipment.manifestStatus": "FAILED",
            }
          : {
              "shipment.manifestStatus": {
                $in: ["NOT_GENERATED", null],
              },
            }),
      },
      {
        $set: {
          "shipment.manifestStatus": "GENERATING",
          "shipment.manifestError": "",
        },
      },
      { new: true }
    );

    if (!claimedOrder?.shipment) {
      throw new ManifestError(
        "Another manifest request may already be in progress. Refresh the order and check its manifest status.",
        409
      );
    }

    responseManifestStatus = "GENERATING";

    const claimedShipment = claimedOrder.shipment;
    const shipmentId = Number(claimedShipment.shipmentId);

    if (
      !Number.isSafeInteger(shipmentId) ||
      shipmentId <= 0
    ) {
      claimedShipment.manifestStatus = "FAILED";
      claimedShipment.manifestError =
        "Invalid Shiprocket shipment ID.";

      await claimedOrder.save();

      responseManifestStatus = "FAILED";

      throw new ManifestError(
        "The saved Shiprocket shipment ID is invalid.",
        409
      );
    }

    remoteRequestStarted = true;

    const result = await shiprocketRequest<unknown>(
      "/manifests/generate",
      {
        method: "POST",
        body: JSON.stringify({
          shipment_id: [shipmentId],
        }),
      }
    );

    if (!isRecord(result)) {
      responseManifestStatus = "UNKNOWN";

      await markManifestUnknown(
        id,
        "Shiprocket returned an unexpected manifest response. Verify the dashboard before retrying."
      );

      throw new ManifestError(
        "Shiprocket returned an unexpected manifest response. Check the dashboard before retrying.",
        502
      );
    }

    const status = Number(result.status);
    const manifestUrl = validManifestUrl(result.manifest_url);

    if (status !== 1 || !manifestUrl) {
      const failureMessage =
        cleanString(result.message) ||
        cleanString(result.response) ||
        "Shiprocket did not confirm manifest generation.";

      claimedShipment.manifestStatus = "FAILED";
      claimedShipment.manifestError = failureMessage;

      await claimedOrder.save();

      responseManifestStatus = "FAILED";

      throw new ManifestError(failureMessage, 502);
    }

    const generatedAt = new Date();

    claimedShipment.manifestStatus = "GENERATED";
    claimedShipment.manifestUrl = manifestUrl;
    claimedShipment.manifestGeneratedAt = generatedAt;
    claimedShipment.manifestError = "";

    claimedShipment.events.push({
      status: claimedShipment.status || "PICKUP_SCHEDULED",
      message: "Shiprocket manifest generated successfully.",
      source: "SHIPROCKET",
      occurredAt: generatedAt,
    });

    await claimedOrder.save();

    responseManifestStatus = "GENERATED";

    return NextResponse.json(
      {
        success: true,
        message: "Shiprocket manifest generated successfully.",
        manifestStatus: "GENERATED",
        manifestUrl,
        manifestGeneratedAt: generatedAt,
      },
      { status: 200, headers: noStore }
    );
  } catch (error) {
    if (error instanceof ManifestError) {
      return NextResponse.json(
        {
          success: false,
          ...(responseManifestStatus
            ? { manifestStatus: responseManifestStatus }
            : {}),
          message: error.message,
        },
        { status: error.status, headers: noStore }
      );
    }

    if (error instanceof ShiprocketError) {
      if (remoteRequestStarted && orderId) {
        responseManifestStatus = "UNKNOWN";

        try {
          await markManifestUnknown(
            orderId,
            "The manifest request result is uncertain. Check Shiprocket before retrying."
          );
        } catch (saveError) {
          console.error(
            "Could not save uncertain manifest state:",
            saveError
          );
        }
      }

      return NextResponse.json(
        {
          success: false,
          ...(responseManifestStatus
            ? { manifestStatus: responseManifestStatus }
            : {}),
          message: remoteRequestStarted
            ? "Shiprocket's manifest result could not be verified. Check the dashboard before retrying."
            : error.message,
        },
        { status: error.status, headers: noStore }
      );
    }

    console.error("Shiprocket manifest generation error:", error);

    if (remoteRequestStarted && orderId) {
      responseManifestStatus = "UNKNOWN";

      try {
        await markManifestUnknown(
          orderId,
          "The manifest request result is uncertain. Verify Shiprocket before retrying."
        );
      } catch (saveError) {
        console.error(
          "Could not save uncertain manifest state:",
          saveError
        );
      }
    }

    return NextResponse.json(
      {
        success: false,
        ...(responseManifestStatus
          ? { manifestStatus: responseManifestStatus }
          : {}),
        message: remoteRequestStarted
          ? "The manifest result is uncertain. Verify the Shiprocket dashboard before retrying."
          : "Unable to generate the manifest.",
      },
      { status: 502, headers: noStore }
    );
  }
}
