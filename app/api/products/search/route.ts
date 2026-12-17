
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Product from "@/models/Product";

export async function GET(request: NextRequest) {
  try {
    const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";

    if (query.length < 2) {
      return NextResponse.json({
        success: true,
        products: [],
      });
    }

    if (query.length > 80) {
      return NextResponse.json(
        { success: false, message: "Search query is too long." },
        { status: 400 }
      );
    }

    const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const searchRegex = new RegExp(escapedQuery, "i");

    await connectDB();

    const products = await Product.find({
      isActive: true,
      $or: [
        { name: searchRegex },
        { category: searchRegex },
        { concern: searchRegex },
      ],
    })
      .select("_id name category concern image images")
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();

    return NextResponse.json({
      success: true,
      products,
    });
  } catch (error) {
    console.error("Product search error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to search products." },
      { status: 500 }
    );
  }
}
