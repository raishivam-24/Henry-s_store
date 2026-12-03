import { NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { requireAdmin } from "@/lib/auth";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 4 * 1024 * 1024;

const noStore = {
  "Cache-Control": "no-store, max-age=0",
};

type ImageFormat = {
  mime: string;
};

function detectImageFormat(buffer: Buffer): ImageFormat | null {
  // JPEG
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { mime: "image/jpeg" };
  }

  // PNG
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([
        0x89, 0x50, 0x4e, 0x47,
        0x0d, 0x0a, 0x1a, 0x0a,
      ])
    )
  ) {
    return { mime: "image/png" };
  }

  // WebP
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return { mime: "image/webp" };
  }

  return null;
}

export async function POST(request: Request) {
  try {
    // Authenticate before processing the uploaded file.
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json(
        {
          success: false,
          message: "Administrator access required.",
        },
        { status: 401, headers: noStore }
      );
    }

    // Reject oversized requests early when Content-Length is available.
    const contentLength = Number(
      request.headers.get("content-length") || 0
    );

    if (
      contentLength > 0 &&
      contentLength > MAX_FILE_SIZE + 128 * 1024
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Image upload request is too large. Maximum image size is 4 MB.",
        },
        { status: 413, headers: noStore }
      );
    }

    const contentType = request.headers.get("content-type") || "";

    if (!contentType.toLowerCase().includes("multipart/form-data")) {
      return NextResponse.json(
        {
          success: false,
          message: "Upload an image using multipart form data.",
        },
        { status: 400, headers: noStore }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        {
          success: false,
          message: "Please select an image file.",
        },
        { status: 400, headers: noStore }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "The selected image is empty.",
        },
        { status: 400, headers: noStore }
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        {
          success: false,
          message: "Image size must not exceed 4 MB.",
        },
        { status: 413, headers: noStore }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const detectedFormat = detectImageFormat(buffer);

    // Do not trust the extension or MIME type supplied by the browser.
    if (!detectedFormat || file.type !== detectedFormat.mime) {
      return NextResponse.json(
        {
          success: false,
          message: "Only valid JPEG, PNG and WebP images are accepted.",
        },
        { status: 400, headers: noStore }
      );
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey || !apiSecret) {
      return NextResponse.json(
        {
          success: false,
          message: "Cloudinary is not configured correctly.",
        },
        { status: 500, headers: noStore }
      );
    }

    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });

    const dataUri =
      `data:${detectedFormat.mime};base64,` +
      buffer.toString("base64");

    const uploaded = await cloudinary.uploader.upload(dataUri, {
      folder: "henrys-store/products",
      resource_type: "image",
      allowed_formats: ["jpg", "jpeg", "png", "webp"],
      unique_filename: true,
      use_filename: false,
      overwrite: false,
    });

    return NextResponse.json(
      {
        success: true,
        message: "Product image uploaded successfully.",
        image: {
          url: uploaded.secure_url,
          publicId: uploaded.public_id,
          format: uploaded.format,
          width: uploaded.width,
          height: uploaded.height,
          bytes: uploaded.bytes,
        },
      },
      { status: 201, headers: noStore }
    );
  } catch (error) {
    console.error("Product image upload error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to upload image. Please try again.",
      },
      { status: 500, headers: noStore }
    );
  }
}