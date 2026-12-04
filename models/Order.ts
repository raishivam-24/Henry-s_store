
import mongoose, { Schema, type Model } from "mongoose";

export interface IOrderItem {
  product: mongoose.Types.ObjectId;
  name: string;
  image: string;
  quantity: number;
  price: number;
}

export interface IShippingAddress {
  name: string;
  phone: string;
  addressLine: string;
  city: string;
  state: string;
  pincode: string;
}

export type ShipmentStatus =
  | "NOT_CREATED"
  | "READY_TO_SHIP"
  | "PICKUP_SCHEDULED"
  | "PICKED_UP"
  | "IN_TRANSIT"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "RTO"
  | "CANCELLED"
  | "EXCEPTION";

export type ShiprocketOrderCreationStatus =
  | "NOT_STARTED"
  | "CREATING"
  | "CREATED"
  | "UNKNOWN";

export type AwbAssignmentStatus =
  | "NOT_ASSIGNED"
  | "ASSIGNING"
  | "ASSIGNED"
  | "FAILED"
  | "UNKNOWN";

export type PickupRequestStatus =
  | "NOT_REQUESTED"
  | "REQUESTING"
  | "REQUESTED"
  | "FAILED"
  | "UNKNOWN";

export type ManifestStatus =
  | "NOT_GENERATED"
  | "GENERATING"
  | "GENERATED"
  | "FAILED"
  | "UNKNOWN";

export interface IShipmentEvent {
  status: ShipmentStatus;
  message: string;
  source: "MANUAL" | "SHIPROCKET";
  occurredAt: Date;
  sourceEventKey?: string;
}

export interface IShipmentPackage {
  weight: number;
  length: number;
  breadth: number;
  height: number;
}

export interface IShipment {
  provider: "MANUAL" | "SHIPROCKET";
  status: ShipmentStatus;
  courierName: string;
  awbCode: string;
  trackingUrl: string;
  shipmentId: string;
  shiprocketOrderId?: string;
  pickupLocation?: string;
  pickupPostcode?: string;
  packageDetails?: IShipmentPackage;
  pickupScheduledAt?: Date | null;

  shiprocketOrderCreationStatus?: ShiprocketOrderCreationStatus;
  shiprocketOrderCreationStartedAt?: Date | null;
  shiprocketOrderCreationError?: string;

  awbAssignmentStatus?: AwbAssignmentStatus;
  awbAssignmentStartedAt?: Date | null;
  awbAssignmentError?: string;

  pickupRequestStatus?: PickupRequestStatus;
  pickupRequestedAt?: Date | null;
  pickupReference?: string;
  pickupRequestError?: string;

  manifestStatus?: ManifestStatus;
  manifestUrl?: string;
  manifestGeneratedAt?: Date | null;
  manifestError?: string;

  lastTrackingUpdateAt?: Date | null;

  events: IShipmentEvent[];
}

export interface IOrder {
  user: mongoose.Types.ObjectId;
  items: IOrderItem[];
  shippingAddress: IShippingAddress;
  subtotal: number;
  shippingFee: number;
  total: number;
  paymentMethod: "COD" | "ONLINE";
  paymentStatus: "PENDING" | "PAID" | "FAILED";
  orderStatus:
    | "PLACED"
    | "CONFIRMED"
    | "PROCESSING"
    | "SHIPPED"
    | "DELIVERED"
    | "CANCELLED";
  shipment?: IShipment;
  createdAt?: Date;
  updatedAt?: Date;
}

const OrderItemSchema = new Schema<IOrderItem>(
  {
    product: {
      type: Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    name: { type: String, required: true },
    image: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const ShippingAddressSchema = new Schema<IShippingAddress>(
  {
    name: { type: String, required: true },
    phone: { type: String, required: true },
    addressLine: { type: String, required: true },
    city: { type: String, required: true },
    state: { type: String, required: true },
    pincode: { type: String, required: true },
  },
  { _id: false }
);

const ShipmentEventSchema = new Schema<IShipmentEvent>(
  {
    status: {
      type: String,
      enum: [
        "NOT_CREATED",
        "READY_TO_SHIP",
        "PICKUP_SCHEDULED",
        "PICKED_UP",
        "IN_TRANSIT",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
        "RTO",
        "CANCELLED",
        "EXCEPTION",
      ],
      required: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
    },
    source: {
      type: String,
      enum: ["MANUAL", "SHIPROCKET"],
      required: true,
    },
    occurredAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    sourceEventKey: {
      type: String,
      trim: true,
      maxlength: 64,
      default: undefined,
    },
  },
  { _id: false }
);

const ShipmentPackageSchema = new Schema<IShipmentPackage>(
  {
    weight: { type: Number, required: true, min: 0.001 },
    length: { type: Number, required: true, min: 0.51 },
    breadth: { type: Number, required: true, min: 0.51 },
    height: { type: Number, required: true, min: 0.51 },
  },
  { _id: false }
);

const ShipmentSchema = new Schema<IShipment>(
  {
    provider: {
      type: String,
      enum: ["MANUAL", "SHIPROCKET"],
      default: "MANUAL",
    },
    status: {
      type: String,
      enum: [
        "NOT_CREATED",
        "READY_TO_SHIP",
        "PICKUP_SCHEDULED",
        "PICKED_UP",
        "IN_TRANSIT",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
        "RTO",
        "CANCELLED",
        "EXCEPTION",
      ],
      default: "NOT_CREATED",
    },
    courierName: {
      type: String,
      default: "",
      trim: true,
      maxlength: 100,
    },
    awbCode: {
      type: String,
      default: "",
      trim: true,
      maxlength: 100,
    },
    trackingUrl: {
      type: String,
      default: "",
      trim: true,
      maxlength: 1000,
    },
    shipmentId: {
      type: String,
      default: "",
      trim: true,
      maxlength: 100,
    },
    shiprocketOrderId: {
      type: String,
      default: "",
      trim: true,
      maxlength: 100,
    },
    pickupLocation: {
      type: String,
      default: "",
      trim: true,
      maxlength: 100,
    },
    pickupPostcode: {
      type: String,
      default: "",
      trim: true,
      maxlength: 10,
    },
    packageDetails: {
      type: ShipmentPackageSchema,
      default: undefined,
    },
    pickupScheduledAt: {
      type: Date,
      default: null,
    },

    shiprocketOrderCreationStatus: {
      type: String,
      enum: [
        "NOT_STARTED",
        "CREATING",
        "CREATED",
        "UNKNOWN",
      ],
      default: "NOT_STARTED",
    },
    shiprocketOrderCreationStartedAt: {
      type: Date,
      default: null,
    },
    shiprocketOrderCreationError: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },

    awbAssignmentStatus: {
      type: String,
      enum: [
        "NOT_ASSIGNED",
        "ASSIGNING",
        "ASSIGNED",
        "FAILED",
        "UNKNOWN",
      ],
      default: "NOT_ASSIGNED",
    },
    awbAssignmentStartedAt: {
      type: Date,
      default: null,
    },
    awbAssignmentError: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },

    pickupRequestStatus: {
      type: String,
      enum: [
        "NOT_REQUESTED",
        "REQUESTING",
        "REQUESTED",
        "FAILED",
        "UNKNOWN",
      ],
      default: "NOT_REQUESTED",
    },
    pickupRequestedAt: {
      type: Date,
      default: null,
    },
    pickupReference: {
      type: String,
      default: "",
      trim: true,
      maxlength: 200,
    },
    pickupRequestError: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },

    manifestStatus: {
      type: String,
      enum: [
        "NOT_GENERATED",
        "GENERATING",
        "GENERATED",
        "FAILED",
        "UNKNOWN",
      ],
      default: "NOT_GENERATED",
    },
    manifestUrl: {
      type: String,
      default: "",
      trim: true,
      maxlength: 1000,
    },
    manifestGeneratedAt: {
      type: Date,
      default: null,
    },
    manifestError: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },

    lastTrackingUpdateAt: {
      type: Date,
      default: null,
    },

    events: {
      type: [ShipmentEventSchema],
      default: [],
    },
  },
  { _id: false }
);

const OrderSchema = new Schema<IOrder>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    items: {
      type: [OrderItemSchema],
      required: true,
      validate: {
        validator: (items: IOrderItem[]) => items.length > 0,
        message: "An order must contain at least one item",
      },
    },
    shippingAddress: {
      type: ShippingAddressSchema,
      required: true,
    },
    subtotal: { type: Number, required: true, min: 0 },
    shippingFee: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    paymentMethod: {
      type: String,
      enum: ["COD", "ONLINE"],
      default: "COD",
    },
    paymentStatus: {
      type: String,
      enum: ["PENDING", "PAID", "FAILED"],
      default: "PENDING",
    },
    orderStatus: {
      type: String,
      enum: [
        "PLACED",
        "CONFIRMED",
        "PROCESSING",
        "SHIPPED",
        "DELIVERED",
        "CANCELLED",
      ],
      default: "PLACED",
    },
    shipment: {
      type: ShipmentSchema,
      default: () => ({}),
    },
  },
  { timestamps: true }
);

const Order: Model<IOrder> =
  mongoose.models.Order ??
  mongoose.model<IOrder>("Order", OrderSchema);

export default Order;
