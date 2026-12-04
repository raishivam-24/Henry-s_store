
import { NextRequest, NextResponse } from "next/server";

import { connectDB } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import Order, { type IShipmentPackage } from "@/models/Order";
import User from "@/models/User";

import {
  getShiprocketPickupLocations,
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

type UnknownRecord = Record<string, unknown>;

type ShiprocketOrderCreationStatus =
  | "NOT_STARTED"
  | "CREATING"
  | "CREATED"
  | "UNKNOWN";

type CourierOption = {
  courierId: number;
  courierName: string;
  rate: number | null;
  rating: number | null;
  estimatedDeliveryDays: number | null;
  estimatedDeliveryDate: string | null;
  pickupAvailability: string | null;
  realtimeTracking: string | null;
  codAvailable: boolean;
};

type ShiprocketCreateResponse = {
  order_id?: number | string;
  shipment_id?: number | string;
  awb_code?: string | null;
  courier_name?: string | null;
  status?: string;
  [key: string]: unknown;
};

class ShipmentIntegrationError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "ShipmentIntegrationError";
    this.status = status;
  }
}

function isRecord(value: unknown): value is UnknownRecord {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isValidOrderId(value: string): boolean {
  return /^[a-f\d]{24}$/i.test(value);
}

function readPositiveNumber(
  value: unknown,
  label: string,
  maximum: number,
  minimumExclusive: number
): number {
  const parsed =
    typeof value === "number" ? value : Number(value);

  if (
    !Number.isFinite(parsed) ||
    parsed <= minimumExclusive ||
    parsed > maximum
  ) {
    throw new ShipmentIntegrationError(
      `${label} must be greater than ${minimumExclusive} and no more than ${maximum}.`
    );
  }

  return parsed;
}

function formatShiprocketOrderDate(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day} ${values.hour}:${values.minute}`;
}

function splitCustomerName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const firstName = parts.shift() || "Customer";

  return {
    firstName,
    lastName: parts.join(" "),
  };
}

function externalId(value: unknown): string | null {
  if (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0
  ) {
    return String(value);
  }

  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }

  return null;
}

function mapCourier(value: unknown): CourierOption | null {
  if (!isRecord(value)) return null;

  const courierId = Number(
    value.courier_company_id ?? value.id
  );

  const name =
    typeof value.courier_name === "string"
      ? value.courier_name
      : "";

  if (
    !Number.isInteger(courierId) ||
    courierId <= 0 ||
    !name
  ) {
    return null;
  }

  const rateValue = Number(
    value.rate ?? value.freight_charge
  );

  const ratingValue = Number(value.rating);
  const daysValue = Number(value.estimated_delivery_days);

  return {
    courierId,
    courierName: name,
    rate: Number.isFinite(rateValue) ? rateValue : null,
    rating: Number.isFinite(ratingValue)
      ? ratingValue
      : null,
    estimatedDeliveryDays:
      Number.isFinite(daysValue) && daysValue > 0
        ? daysValue
        : null,
    estimatedDeliveryDate:
      typeof value.etd === "string" ? value.etd : null,
    pickupAvailability:
      typeof value.pickup_availability === "string"
        ? value.pickup_availability
        : null,
    realtimeTracking:
      typeof value.realtime_tracking === "string"
        ? value.realtime_tracking
        : null,
    codAvailable:
      value.cod === 1 || value.cod === true,
  };
}

async function markOrderCreationUnknown(
  orderId: string,
  message: string
) {
  await Order.updateOne(
    {
      _id: orderId,
      "shipment.shiprocketOrderCreationStatus": "CREATING",
    },
    {
      $set: {
        "shipment.shiprocketOrderCreationStatus": "UNKNOWN",
        "shipment.shiprocketOrderCreationError": message,
      },
    }
  );
}

function creationStateMessage(
  status: ShiprocketOrderCreationStatus
) {
  if (status === "CREATING") {
    return "A Shiprocket order creation request is already in progress. Do not submit another request.";
  }

  if (status === "UNKNOWN") {
    return "The previous Shiprocket order creation result is uncertain. Check the Shiprocket dashboard for this store order before taking another action. Automatic retry is disabled to prevent duplicate orders.";
  }

  if (status === "CREATED") {
    return "This order is already marked as created in Shiprocket. Refresh the shipment details instead of creating it again.";
  }

  return "Unable to create another Shiprocket order for this store order.";
}

/**
 * POST:
 * Create an order in Shiprocket.
 *
 * An atomic database claim prevents concurrent duplicate requests.
 * An uncertain remote result is never retried automatically.
 */
export async function POST(
  request: NextRequest,
  context: RouteContext
) {
  let orderId = "";
  let remoteRequestStarted = false;

  let responseCreationStatus:
    | ShiprocketOrderCreationStatus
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

    if (!isValidOrderId(id)) {
      throw new ShipmentIntegrationError(
        "Invalid order ID.",
        400
      );
    }

    await connectDB();

    const order = await Order.findById(id);

    if (!order) {
      throw new ShipmentIntegrationError(
        "Order not found.",
        404
      );
    }

    if (order.orderStatus === "CANCELLED") {
      throw new ShipmentIntegrationError(
        "A cancelled order cannot be sent to Shiprocket.",
        409
      );
    }

    if (order.orderStatus !== "PROCESSING") {
      throw new ShipmentIntegrationError(
        "Move the order to Processing before creating a Shiprocket order.",
        409
      );
    }

    if (
      order.paymentMethod === "ONLINE" &&
      order.paymentStatus !== "PAID"
    ) {
      throw new ShipmentIntegrationError(
        "An online order must be paid before it can be sent to Shiprocket.",
        409
      );
    }

    const existingShipment = order.shipment;

    if (existingShipment?.shiprocketOrderId) {
      return NextResponse.json(
        {
          success: false,
          shiprocketOrderCreationStatus: "CREATED",
          shiprocketOrderId:
            existingShipment.shiprocketOrderId,
          shipmentId: existingShipment.shipmentId,
          message:
            "A Shiprocket order already exists for this store order. Refresh courier options instead of creating it again.",
        },
        { status: 409, headers: noStore }
      );
    }

    const currentCreationStatus =
      existingShipment?.shiprocketOrderCreationStatus ||
      "NOT_STARTED";

    responseCreationStatus = currentCreationStatus;

    if (
      currentCreationStatus === "CREATING" ||
      currentCreationStatus === "UNKNOWN" ||
      currentCreationStatus === "CREATED"
    ) {
      throw new ShipmentIntegrationError(
        creationStateMessage(currentCreationStatus),
        409
      );
    }

    if (
      existingShipment &&
      (
        existingShipment.status !== "NOT_CREATED" ||
        existingShipment.awbCode ||
        existingShipment.courierName ||
        existingShipment.provider === "SHIPROCKET"
      )
    ) {
      throw new ShipmentIntegrationError(
        "A shipment has already been recorded for this order. A new Shiprocket order cannot be created on top of it.",
        409
      );
    }

    const body: unknown = await request
      .json()
      .catch(() => null);

    if (!isRecord(body)) {
      throw new ShipmentIntegrationError(
        "Invalid request body.",
        400
      );
    }

    const allowedKeys = [
      "pickupLocation",
      "weight",
      "length",
      "breadth",
      "height",
    ];

    if (Object.keys(body).some((key) => !allowedKeys.includes(key))) {
      throw new ShipmentIntegrationError(
        "Unsupported Shiprocket order field.",
        400
      );
    }

    const pickupLocationName =
      typeof body.pickupLocation === "string"
        ? body.pickupLocation.trim().slice(0, 100)
        : "";

    if (!pickupLocationName) {
      throw new ShipmentIntegrationError(
        "Select a pickup location.",
        400
      );
    }

    const packageDetails: IShipmentPackage = {
      weight: readPositiveNumber(
        body.weight,
        "Package weight (kg)",
        500,
        0
      ),
      length: readPositiveNumber(
        body.length,
        "Package length (cm)",
        1000,
        0.5
      ),
      breadth: readPositiveNumber(
        body.breadth,
        "Package breadth (cm)",
        1000,
        0.5
      ),
      height: readPositiveNumber(
        body.height,
        "Package height (cm)",
        1000,
        0.5
      ),
    };

    const pickupLocations =
      await getShiprocketPickupLocations();

    const pickupLocation = pickupLocations.find(
      (location) => location.name === pickupLocationName
    );

    if (!pickupLocation) {
      throw new ShipmentIntegrationError(
        "The selected pickup location is not available in the connected Shiprocket account. Refresh pickup locations and try again.",
        400
      );
    }

    if (!/^\d{6}$/.test(pickupLocation.pincode)) {
      throw new ShipmentIntegrationError(
        "The selected Shiprocket pickup location does not have a valid 6-digit pincode.",
        409
      );
    }

    const address = order.shippingAddress;

    if (
      !address?.name ||
      !address.addressLine ||
      !address.city ||
      !address.state ||
      !/^\d{6}$/.test(address.pincode) ||
      !/^\d{10}$/.test(address.phone)
    ) {
      throw new ShipmentIntegrationError(
        "The customer's shipping address is incomplete or invalid. Update the address before creating the Shiprocket order.",
        409
      );
    }

    const user = await User.findById(order.user)
      .select("email")
      .lean();

    if (!user?.email) {
      throw new ShipmentIntegrationError(
        "The customer account does not have an email address required by Shiprocket.",
        409
      );
    }

    if (!Array.isArray(order.items) || order.items.length === 0) {
      throw new ShipmentIntegrationError(
        "This order does not contain any shippable items.",
        409
      );
    }

    const customerName = splitCustomerName(address.name);

    const payload = {
      order_id: String(order._id),
      order_date: formatShiprocketOrderDate(
        order.createdAt || new Date()
      ),
      pickup_location: pickupLocation.name,

      billing_customer_name: customerName.firstName,
      billing_last_name: customerName.lastName,
      billing_address: address.addressLine,
      billing_city: address.city.slice(0, 30),
      billing_pincode: Number(address.pincode),
      billing_state: address.state,
      billing_country: "India",
      billing_email: user.email,
      billing_phone: Number(address.phone),

      shipping_is_billing: true,

      order_items: order.items.map((item) => ({
        name: item.name,
        sku: `HENRYS-${String(item.product)}`,
        units: item.quantity,
        selling_price: item.price,
      })),

      payment_method:
        order.paymentMethod === "COD" ? "COD" : "Prepaid",

      shipping_charges: order.shippingFee,
      sub_total: order.subtotal,

      length: packageDetails.length,
      breadth: packageDetails.breadth,
      height: packageDetails.height,
      weight: packageDetails.weight,
    };

    // Claim creation atomically. Only one request can change
    // NOT_STARTED to CREATING for this order.
    const startedAt = new Date();

    const claimedOrder = await Order.findOneAndUpdate(
      {
        _id: id,
        orderStatus: "PROCESSING",
        "shipment.provider": { $in: ["MANUAL", null] },
        "shipment.status": { $in: ["NOT_CREATED", null] },
        "shipment.shiprocketOrderId": { $in: ["", null] },
        "shipment.awbCode": { $in: ["", null] },
        "shipment.courierName": { $in: ["", null] },
        "shipment.shiprocketOrderCreationStatus": {
          $in: ["NOT_STARTED", null],
        },
      },
      {
        $set: {
          "shipment.shiprocketOrderCreationStatus": "CREATING",
          "shipment.shiprocketOrderCreationStartedAt": startedAt,
          "shipment.shiprocketOrderCreationError": "",
          "shipment.pickupLocation": pickupLocation.name,
          "shipment.pickupPostcode": pickupLocation.pincode,
          "shipment.packageDetails": packageDetails,
        },
      },
      { new: true }
    );

    if (!claimedOrder) {
      const latestOrder = await Order.findById(id).lean();

      const latestShipment = latestOrder?.shipment;

      const latestStatus =
        latestShipment?.shiprocketOrderCreationStatus ||
        "NOT_STARTED";

      if (latestShipment?.shiprocketOrderId) {
        throw new ShipmentIntegrationError(
          "A Shiprocket order already exists. Refresh the order instead of creating another one.",
          409
        );
      }

      if (
        latestStatus === "CREATING" ||
        latestStatus === "UNKNOWN" ||
        latestStatus === "CREATED"
      ) {
        responseCreationStatus = latestStatus;

        throw new ShipmentIntegrationError(
          creationStateMessage(latestStatus),
          409
        );
      }

      throw new ShipmentIntegrationError(
        "This order changed while Shiprocket order creation was starting. Refresh the order and try again only after checking its shipment state.",
        409
      );
    }

    responseCreationStatus = "CREATING";

    // From this point onward, any transport or persistence failure
    // must be treated as uncertain to prevent duplicate remote orders.
    remoteRequestStarted = true;

    const shiprocketResponse =
      await shiprocketRequest<ShiprocketCreateResponse>(
        "/orders/create/adhoc",
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      );

    const shiprocketOrderId = externalId(
      shiprocketResponse.order_id
    );

    const shipmentId = externalId(
      shiprocketResponse.shipment_id
    );

    if (!shiprocketOrderId || !shipmentId) {
      throw new ShipmentIntegrationError(
        "Shiprocket responded without both order and shipment IDs. The result is uncertain. Check the Shiprocket dashboard before taking another action.",
        502
      );
    }

    const now = new Date();

    const savedOrder = await Order.findOneAndUpdate(
      {
        _id: id,
        orderStatus: "PROCESSING",
        "shipment.shiprocketOrderCreationStatus": "CREATING",
        "shipment.shiprocketOrderId": { $in: ["", null] },
      },
      {
        $set: {
          "shipment.provider": "SHIPROCKET",
          "shipment.status": "READY_TO_SHIP",
          "shipment.courierName": "",
          "shipment.awbCode": "",
          "shipment.trackingUrl": "",
          "shipment.shipmentId": shipmentId,
          "shipment.shiprocketOrderId": shiprocketOrderId,
          "shipment.shiprocketOrderCreationStatus": "CREATED",
          "shipment.shiprocketOrderCreationError": "",
          "shipment.awbAssignmentStatus": "NOT_ASSIGNED",
          "shipment.awbAssignmentError": "",
          "shipment.pickupLocation": pickupLocation.name,
          "shipment.pickupPostcode": pickupLocation.pincode,
          "shipment.packageDetails": packageDetails,
          "shipment.pickupScheduledAt": null,
        },
        $push: {
          "shipment.events": {
            status: "READY_TO_SHIP",
            message:
              "Shiprocket order created. Courier selection and AWB assignment are still pending.",
            source: "SHIPROCKET",
            occurredAt: now,
          },
        },
      },
      { new: true }
    );

    if (!savedOrder?.shipment) {
      throw new ShipmentIntegrationError(
        "Shiprocket created the order, but the local shipment record could not be confirmed. Check the Shiprocket dashboard before taking another action.",
        502
      );
    }

    responseCreationStatus = "CREATED";

    return NextResponse.json(
      {
        success: true,
        message:
          "Shiprocket order created. No courier has been assigned and no pickup has been booked.",
        shiprocketOrderCreationStatus: "CREATED",
        shiprocketOrderId,
        shipmentId,
        order: {
          _id: String(savedOrder._id),
          orderStatus: savedOrder.orderStatus,
          shipment: savedOrder.shipment,
        },
      },
      { status: 201, headers: noStore }
    );
  } catch (error) {
    if (remoteRequestStarted && orderId) {
      responseCreationStatus = "UNKNOWN";

      try {
        await markOrderCreationUnknown(
          orderId,
          "The Shiprocket order creation result could not be confirmed. Check the Shiprocket dashboard before retrying."
        );
      } catch (saveError) {
        console.error(
          "Could not save uncertain Shiprocket order state:",
          saveError
        );
      }
    }

    if (error instanceof ShipmentIntegrationError) {
      return NextResponse.json(
        {
          success: false,
          ...(responseCreationStatus
            ? {
                shiprocketOrderCreationStatus:
                  responseCreationStatus,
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
          ...(responseCreationStatus
            ? {
                shiprocketOrderCreationStatus:
                  responseCreationStatus,
              }
            : {}),
          message: remoteRequestStarted
            ? "Shiprocket's order creation result could not be verified. Check the Shiprocket dashboard before retrying."
            : error.message,
        },
        { status: error.status, headers: noStore }
      );
    }

    console.error(
      "Shiprocket order creation error:",
      error
    );

    return NextResponse.json(
      {
        success: false,
        ...(responseCreationStatus
          ? {
              shiprocketOrderCreationStatus:
                responseCreationStatus,
            }
          : {}),
        message: remoteRequestStarted
          ? "The Shiprocket order creation result is uncertain. Check the Shiprocket dashboard before retrying."
          : "Unable to create the Shiprocket order.",
      },
      { status: 502, headers: noStore }
    );
  }
}

/**
 * GET:
 * Fetch courier options for an order already created
 * in Shiprocket. This does not assign a courier or AWB.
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

    if (!isValidOrderId(id)) {
      throw new ShipmentIntegrationError(
        "Invalid order ID.",
        400
      );
    }

    await connectDB();

    const order = await Order.findById(id).lean();

    if (!order) {
      throw new ShipmentIntegrationError(
        "Order not found.",
        404
      );
    }

    const shipment = order.shipment;

    if (
      !shipment ||
      shipment.provider !== "SHIPROCKET" ||
      !shipment.shiprocketOrderId ||
      !shipment.pickupPostcode
    ) {
      const creationStatus =
        shipment?.shiprocketOrderCreationStatus;

      if (
        creationStatus === "CREATING" ||
        creationStatus === "UNKNOWN"
      ) {
        return NextResponse.json(
          {
            success: false,
            shiprocketOrderCreationStatus: creationStatus,
            message: creationStateMessage(creationStatus),
          },
          { status: 409, headers: noStore }
        );
      }

      throw new ShipmentIntegrationError(
        "Create the Shiprocket order before checking courier availability.",
        409
      );
    }

    const deliveryPostcode =
      order.shippingAddress?.pincode;

    if (!/^\d{6}$/.test(deliveryPostcode || "")) {
      throw new ShipmentIntegrationError(
        "The customer's delivery pincode is invalid.",
        409
      );
    }

    const query = new URLSearchParams({
      pickup_postcode: shipment.pickupPostcode,
      delivery_postcode: deliveryPostcode,
      order_id: shipment.shiprocketOrderId,
    });

    const serviceability =
      await shiprocketRequest<unknown>(
        `/courier/serviceability/?${query.toString()}`,
        { method: "GET" }
      );

    if (
      !isRecord(serviceability) ||
      !isRecord(serviceability.data)
    ) {
      throw new ShipmentIntegrationError(
        "Shiprocket returned an unexpected courier availability response.",
        502
      );
    }

    const rawCouriers =
      serviceability.data.available_courier_companies;

    if (!Array.isArray(rawCouriers)) {
      throw new ShipmentIntegrationError(
        "Shiprocket did not return a courier list for this route.",
        502
      );
    }

    const couriers = rawCouriers
      .map(mapCourier)
      .filter(
        (courier): courier is CourierOption =>
          courier !== null
      );

    const recommendedValue = Number(
      serviceability.data.recommended_courier_company_id ??
        serviceability.data.shiprocket_recommended_courier_id
    );

    return NextResponse.json(
      {
        success: true,
        shiprocketOrderCreationStatus: "CREATED",
        shiprocketOrderId: shipment.shiprocketOrderId,
        shipmentId: shipment.shipmentId,
        couriers,
        recommendedCourierId:
          Number.isInteger(recommendedValue) &&
          recommendedValue > 0
            ? recommendedValue
            : null,
        count: couriers.length,
      },
      { status: 200, headers: noStore }
    );
  } catch (error) {
    if (error instanceof ShipmentIntegrationError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
        },
        { status: error.status, headers: noStore }
      );
    }

    if (error instanceof ShiprocketError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
        },
        { status: error.status, headers: noStore }
      );
    }

    console.error(
      "Shiprocket courier serviceability error:",
      error
    );

    return NextResponse.json(
      {
        success: false,
        message: "Unable to fetch available couriers.",
      },
      { status: 502, headers: noStore }
    );
  }
}
