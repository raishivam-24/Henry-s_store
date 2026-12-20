
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Product from "@/models/Product";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;

    const category = searchParams.get("category")?.trim() ?? "";
    const concern = searchParams.get("concern")?.trim() ?? "";
    const exclude = searchParams.get("exclude")?.trim() ?? "";

    if (!category && !concern) {
      return NextResponse.json({
        success: true,
        products: [],
      });
    }

    const escapeRegex = (value: string) =>
      value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const conditions = [];

    if (category) {
      conditions.push({
        category: new RegExp(`^${escapeRegex(category)}$`, "i"),
      });
    }

    if (concern) {
      conditions.push({
        concern: new RegExp(`^${escapeRegex(concern)}$`, "i"),
      });
    }

    await connectDB();

    const products = await Product.find({
      isActive: true,
      ...(exclude ? { _id: { $ne: exclude } } : {}),
      $or: conditions,
    })
      .select(
        "_id name slug category concern price originalPrice image images rating reviewCount badge"
      )
      .sort({ createdAt: -1 })
      .limit(8)
      .lean();

    return NextResponse.json({
      success: true,
      products,
    });
  } catch (error) {
    console.error("Related products error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load related products." },
      { status: 500 }
    );
  }
}
