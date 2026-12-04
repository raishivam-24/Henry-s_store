import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { connectDB } from "@/lib/db";
import Order, { type ShipmentStatus } from "@/models/Order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = {
  "Cache-Control": "no-store, max-age=0",
};

const TRACKING_PAGE_URL =
  "https://www.shiprocket.in/shipment-tracking/";

type UnknownRecord = Record<string, unknown>;

type TrackingScan = {
  date?: unknown;
  status?: unknown;
  activity?: unknown;
  location?: unknown;
  "sr-status"?: unknown;
  "sr-status-label"?: unknown;
};

type TrackingWebhook = {
  awb?: unknown;
  courier_name?: unknown;
  current_status?: unknown;
  current_status_id?: unknown;
  shipment_status?: unknown;
  shipment_status_id?: unknown;
  current_timestamp?: unknown;
  scans?: unknown;
};

type TrackingEvent = {
  status: ShipmentStatus;
  message: string;
  source: "SHIPROCKET";
  occurredAt: Date;
  sourceEventKey: string;
};

function isRecord(value: unknown): value is UnknownRecord {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function cleanString(
  value: unknown,
  maxLength = 300
): string {
  if (typeof value !== "string") return "";

  return value.trim().slice(0, maxLength);
}

function positiveStatusCode(value: unknown): number | null {
  const number =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : NaN;

  return Number.isSafeInteger(number) && number > 0
    ? number
    : null;
}

function parseShiprocketDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) {
    return null;
  }

  const raw = value.trim();

  // Shiprocket webhook example: 23 05 2023 11:43:52
  const dayFirst = raw.match(
    /^(\d{2})[ -](\d{2})[ -](\d{4})\s+(\d{2}):(\d{2}):(\d{2})$/
  );

  if (dayFirst) {
    const [, day, month, year, hour, minute, second] =
      dayFirst;

    const date = new Date(
      `${year}-${month}-${day}T${hour}:${minute}:${second}+05:30`
    );

    return Number.isNaN(date.getTime()) ? null : date;
  }

  // Shiprocket API example: 2023-05-23 15:40:19
  const yearFirst = raw.match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/
  );

  if (yearFirst) {
    const [, year, month, day, hour, minute, second] =
      yearFirst;

    const date = new Date(
      `${year}-${month}-${day}T${hour}:${minute}:${second}+05:30`
    );

    return Number.isNaN(date.getTime()) ? null : date;
  }

  const parsed = new Date(raw);

  return Number.isNaN(parsed.getTime())
    ? null
    : parsed;
}

function mapShiprocketStatus(
  code: number | null,
  label: string,
  fallback: ShipmentStatus
): ShipmentStatus {
  const codeMap: Record<number, ShipmentStatus> = {
    5: "READY_TO_SHIP",
    6: "IN_TRANSIT",
    7: "DELIVERED",
    8: "CANCELLED",
    9: "RTO",
    10: "RTO",
    12: "EXCEPTION",
    13: "EXCEPTION",
    14: "RTO",
    15: "PICKUP_SCHEDULED",
    17: "OUT_FOR_DELIVERY",
    18: "IN_TRANSIT",
    19: "PICKUP_SCHEDULED",
    20: "EXCEPTION",
    21: "EXCEPTION",
    22: "IN_TRANSIT",
    24: "EXCEPTION",
    25: "EXCEPTION",
    27: "PICKUP_SCHEDULED",
    38: "IN_TRANSIT",
    39: "EXCEPTION",
    40: "RTO",
    41: "RTO",
    42: "PICKED_UP",
    44: "EXCEPTION",
    45: "CANCELLED",
    46: "RTO",
    47: "EXCEPTION",
    48: "IN_TRANSIT",
    49: "IN_TRANSIT",
    50: "IN_TRANSIT",
    51: "PICKED_UP",
    52: "READY_TO_SHIP",
    54: "IN_TRANSIT",
    55: "IN_TRANSIT",
    56: "IN_TRANSIT",
    57: "IN_TRANSIT",
    58: "IN_TRANSIT",
    59: "READY_TO_SHIP",
    60: "READY_TO_SHIP",
    61: "READY_TO_SHIP",
    62: "READY_TO_SHIP",
    63: "READY_TO_SHIP",
    64: "IN_TRANSIT",
    65: "IN_TRANSIT",
    66: "IN_TRANSIT",
    67: "READY_TO_SHIP",
    68: "IN_TRANSIT",
    71: "EXCEPTION",
    72: "EXCEPTION",
    75: "RTO",
    76: "EXCEPTION",
    77: "EXCEPTION",
    78: "RTO",
  };

  if (code !== null && codeMap[code]) {
    return codeMap[code];
  }

  const normalized = label
    .toUpperCase()
    .replace(/[_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Do not interpret partial delivery as full delivery.
  if (normalized.includes("PARTIAL DELIVERED")) {
    return fallback;
  }

  // Check RTO before generic DELIVERED.
  // For example, "RTO Delivered" is not a customer delivery.
  if (
    normalized.includes("RTO") ||
    normalized.includes("RETURN TO ORIGIN")
  ) {
    return "RTO";
  }

  if (normalized.includes("OUT FOR DELIVERY")) {
    return "OUT_FOR_DELIVERY";
  }

  if (
    normalized === "PICKED UP" ||
    normalized.includes("SHIPMENT PICKED UP") ||
    normalized.includes("HANDED OVER TO COURIER")
  ) {
    return "PICKED_UP";
  }

  if (
    normalized.includes("DELIVERED") &&
    !normalized.includes("UNDELIVERED")
  ) {
    return "DELIVERED";
  }

  if (
    normalized.includes("CANCELLED") ||
    normalized.includes("CANCELED")
  ) {
    return "CANCELLED";
  }

  if (
    normalized.includes("PICKUP BOOKED") ||
    normalized.includes("PICKUP SCHEDULED") ||
    normalized.includes("PICKUP RESCHEDULED") ||
    normalized.includes("OUT FOR PICKUP")
  ) {
    return "PICKUP_SCHEDULED";
  }

  if (
    normalized.includes("PICKUP EXCEPTION") ||
    normalized.includes("PICKUP ERROR") ||
    normalized.includes("DAMAGED") ||
    normalized.includes("DESTROYED") ||
    normalized.includes("UNTRACEABLE") ||
    normalized.includes("QC FAILED") ||
    normalized.includes("UNDELIVERED") ||
    normalized.includes("MISROUTED") ||
    normalized.includes("EXCEPTION") ||
    normalized.includes("LOST")
  ) {
    return "EXCEPTION";
  }

  if (
    normalized.includes("IN TRANSIT") ||
    normalized.includes("REACHED") ||
    normalized.includes("IN FLIGHT") ||
    normalized.includes("CUSTOM CLEARED")
  ) {
    return "IN_TRANSIT";
  }

  if (
    normalized.includes("MANIFEST") ||
    normalized.includes("SHIPMENT BOOKED") ||
    normalized.includes("READY TO SHIP")
  ) {
    return "READY_TO_SHIP";
  }

  // An unknown status must not overwrite a known state.
  return fallback;
}

function createEventKey(
  awb: string,
  date: string,
  code: string,
  label: string,
  activity: string,
  location: string
): string {
  return createHash("sha256")
    .update(
      [
        awb,
        date,
        code,
        label,
        activity,
        location,
      ].join("|")
    )
    .digest("hex");
}

function isValidAwb(value: string): boolean {
  return (
    value.length >= 5 &&
    value.length <= 50 &&
    /^[a-zA-Z0-9-]+$/.test(value)
  );
}

function getWebhookEvents(
  body: TrackingWebhook,
  awb: string,
  fallbackStatus: ShipmentStatus,
  fallbackDate: Date
): TrackingEvent[] {
  const rawScans = Array.isArray(body.scans)
    ? body.scans
    : [];

  const scans = rawScans.filter(isRecord) as TrackingScan[];

  const candidates: TrackingScan[] =
    scans.length > 0
      ? scans
      : [
          {
            date: body.current_timestamp,
            status: body.current_status_id,
            "sr-status": body.shipment_status_id,
            "sr-status-label": body.shipment_status,
            activity: body.current_status,
          },
        ];

  const events: TrackingEvent[] = [];

  for (const scan of candidates) {
    const dateText = cleanString(scan.date, 100);

    const code =
      positiveStatusCode(scan["sr-status"]) ??
      positiveStatusCode(scan.status);

    const statusLabel =
      cleanString(scan["sr-status-label"], 100) ||
      cleanString(body.shipment_status, 100) ||
      cleanString(body.current_status, 100);

    const activity = cleanString(scan.activity, 240);
    const location = cleanString(scan.location, 120);

    if (!dateText && !statusLabel && !activity && !location) {
      continue;
    }

    const occurredAt =
      parseShiprocketDate(scan.date) ||
      parseShiprocketDate(body.current_timestamp) ||
      fallbackDate;

    const status = mapShiprocketStatus(
      code,
      statusLabel || activity,
      fallbackStatus
    );

    const message = [
      activity || statusLabel || "Courier tracking update",
      location ? `Location: ${location}` : "",
    ]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 300);

    const sourceEventKey = createEventKey(
      awb,
      dateText,
      String(code ?? ""),
      statusLabel,
      activity,
      location
    );

    events.push({
      status,
      message,
      source: "SHIPROCKET",
      occurredAt,
      sourceEventKey,
    });
  }

  return events;
}

function isValidWebhookToken(
  expectedToken: string,
  providedToken: string
): boolean {
  const expected = Buffer.from(expectedToken, "utf8");
  const provided = Buffer.from(providedToken, "utf8");

  if (expected.length !== provided.length) {
    return false;
  }

  return timingSafeEqual(expected, provided);
}

export async function POST(request: NextRequest) {
  try {
    const expectedToken =
      process.env.SHIPROCKET_WEBHOOK_TOKEN || "";

    if (!expectedToken) {
      console.error(
        "SHIPROCKET_WEBHOOK_TOKEN is not configured."
      );

      return NextResponse.json(
        {
          success: false,
          message: "Webhook authentication is not configured.",
        },
        { status: 503, headers: noStore }
      );
    }

    const providedToken =
      request.headers.get("x-api-key") || "";

    if (
      !isValidWebhookToken(
        expectedToken,
        providedToken
      )
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized webhook request.",
        },
        { status: 401, headers: noStore }
      );
    }

    const body: unknown = await request
      .json()
      .catch(() => null);

    if (!isRecord(body)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid webhook payload.",
        },
        { status: 400, headers: noStore }
      );
    }

    const webhook = body as TrackingWebhook;

    const awb = cleanString(webhook.awb, 50);

    if (!isValidAwb(awb)) {
      return NextResponse.json(
        {
          success: false,
          message: "A valid AWB is required.",
        },
        { status: 400, headers: noStore }
      );
    }

    await connectDB();

    const order = await Order.findOne({
      "shipment.provider": "SHIPROCKET",
      "shipment.awbCode": awb,
    });

    if (!order?.shipment) {
      // Respond 200 for an authenticated but unmatched AWB
      // so Shiprocket does not keep retrying an unknown order.
      console.warn(
        "Courier webhook received for an unknown AWB:",
        awb
      );

      return NextResponse.json(
        {
          success: true,
          ignored: true,
          message: "No matching shipment was found.",
        },
        { status: 200, headers: noStore }
      );
    }

    const shipment = order.shipment;

    const currentShipmentStatus = shipment.status;

    const currentStatusCode =
      positiveStatusCode(webhook.shipment_status_id) ??
      positiveStatusCode(webhook.current_status_id);

    const currentStatusLabel =
      cleanString(webhook.shipment_status, 100) ||
      cleanString(webhook.current_status, 100);

    const mappedCurrentStatus = mapShiprocketStatus(
      currentStatusCode,
      currentStatusLabel,
      currentShipmentStatus
    );

    const currentTimestamp = parseShiprocketDate(
      webhook.current_timestamp
    );

    const now = new Date();

    const events = getWebhookEvents(
      webhook,
      awb,
      mappedCurrentStatus,
      currentTimestamp || now
    );

    // Save every new scan once. The conditional update makes
    // duplicate webhook deliveries idempotent.
    let eventsAdded = 0;

    for (const event of events) {
      const savedEvent = await Order.updateOne(
        {
          _id: order._id,
          "shipment.provider": "SHIPROCKET",
          "shipment.awbCode": awb,
          "shipment.events.sourceEventKey": {
            $ne: event.sourceEventKey,
          },
        },
        {
          $push: {
            "shipment.events": event,
          },
        }
      );

      if (savedEvent.modifiedCount > 0) {
        eventsAdded += 1;
      }
    }

    const latestScanDate = events.reduce<Date | null>(
      (latest, event) => {
        if (!latest || event.occurredAt > latest) {
          return event.occurredAt;
        }

        return latest;
      },
      null
    );

    const updateTimestamp =
      currentTimestamp &&
      (!latestScanDate || currentTimestamp > latestScanDate)
        ? currentTimestamp
        : latestScanDate || currentTimestamp || now;

    const courierName = cleanString(
      webhook.courier_name,
      100
    );

    // Ignore stale webhook status updates. Old scan events
    // can still be recorded, but they cannot roll the shipment
    // status backwards.
    const updatedOrder = await Order.findOneAndUpdate(
      {
        _id: order._id,
        "shipment.provider": "SHIPROCKET",
        "shipment.awbCode": awb,
        $or: [
          {
            "shipment.lastTrackingUpdateAt": {
              $lt: updateTimestamp,
            },
          },
          {
            "shipment.lastTrackingUpdateAt": {
              $exists: false,
            },
          },
          {
            "shipment.lastTrackingUpdateAt": null,
          },
        ],
      },
      {
        $set: {
          "shipment.status": mappedCurrentStatus,
          "shipment.lastTrackingUpdateAt": updateTimestamp,
          "shipment.trackingUrl": TRACKING_PAGE_URL,
          ...(courierName
            ? {
                "shipment.courierName": courierName,
              }
            : {}),
        },
      },
      { new: true }
    );

    const statusWasUpdated = Boolean(updatedOrder);

    if (statusWasUpdated) {
      if (
        mappedCurrentStatus === "PICKED_UP" ||
        mappedCurrentStatus === "IN_TRANSIT" ||
        mappedCurrentStatus === "OUT_FOR_DELIVERY"
      ) {
        await Order.updateOne(
          {
            _id: order._id,
            orderStatus: "PROCESSING",
          },
          {
            $set: {
              orderStatus: "SHIPPED",
            },
          }
        );
      }

      if (mappedCurrentStatus === "DELIVERED") {
        await Order.updateOne(
          {
            _id: order._id,
            orderStatus: {
              $in: ["PROCESSING", "SHIPPED"],
            },
          },
          {
            $set: {
              orderStatus: "DELIVERED",
            },
          }
        );
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: "Tracking update received.",
        eventsAdded,
        statusUpdated: statusWasUpdated,
        shipmentStatus: mappedCurrentStatus,
      },
      { status: 200, headers: noStore }
    );
  } catch (error) {
    console.error("Courier tracking webhook error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to process tracking update.",
      },
      { status: 500, headers: noStore }
    );
  }
}