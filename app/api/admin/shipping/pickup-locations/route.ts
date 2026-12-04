
import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth";
import {
  getShiprocketPickupLocations,
  ShiprocketError,
} from "@/lib/shiprocket";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = {
  "Cache-Control": "no-store, max-age=0",
};

export async function GET() {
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

    const pickupLocations =
      await getShiprocketPickupLocations();

    return NextResponse.json(
      {
        success: true,
        connected: true,
        pickupLocations,
        count: pickupLocations.length,
        message: "Shiprocket connection successful.",
      },
      { status: 200, headers: noStore }
    );
  } catch (error) {
    if (error instanceof ShiprocketError) {
      return NextResponse.json(
        {
          success: false,
          connected: false,
          message: error.message,
        },
        { status: error.status, headers: noStore }
      );
    }

    console.error("Shiprocket pickup locations error:", error);

    return NextResponse.json(
      {
        success: false,
        connected: false,
        message: "Could not connect to Shiprocket.",
      },
      { status: 502, headers: noStore }
    );
  }
}
