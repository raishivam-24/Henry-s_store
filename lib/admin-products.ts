import type { IProduct } from "@/models/Product";

type ValidationResult = {
  data: Partial<IProduct>;
  errors: string[];
};

function isObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function isValidImage(value: string): boolean {
  if (
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.includes("\\")
  ) {
    return true;
  }

  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export function validateProductInput(
  input: unknown,
  partial = false
): ValidationResult {
  const errors: string[] = [];
  const data: Partial<IProduct> = {};

  if (!isObject(input)) {
    return {
      data,
      errors: ["Request body must be a valid JSON object."],
    };
  }

  const has = (key: string) =>
    Object.prototype.hasOwnProperty.call(input, key);

  // Required text fields on creation.
  const requiredText = [
    ["name", 2, 120],
    ["description", 10, 5000],
    ["category", 2, 80],
  ] as const;

  for (const [key, min, max] of requiredText) {
    if (!has(key) && partial) continue;

    const value = input[key];

    if (typeof value !== "string") {
      errors.push(`${key} must be text.`);
      continue;
    }

    const cleaned = value.trim();

    if (cleaned.length < min || cleaned.length > max) {
      errors.push(
        `${key} must be between ${min} and ${max} characters.`
      );
      continue;
    }

    if (key === "name") data.name = cleaned;
    if (key === "description") data.description = cleaned;
    if (key === "category") data.category = cleaned;
  }

  // Optional text fields.
  for (const [key, max] of [
    ["concern", 120],
    ["badge", 40],
  ] as const) {
    if (!has(key)) {
      if (!partial && key === "concern") data.concern = "";
      if (!partial && key === "badge") data.badge = "";
      continue;
    }

    const value = input[key];

    if (typeof value !== "string" || value.trim().length > max) {
      errors.push(`${key} must be text with at most ${max} characters.`);
      continue;
    }

    if (key === "concern") data.concern = value.trim();
    if (key === "badge") data.badge = value.trim();
  }

  // Slug.
  if (has("slug")) {
    if (typeof input.slug !== "string") {
      errors.push("slug must be text.");
    } else {
      const slug = slugify(input.slug);

      if (!slug || slug.length > 150) {
        errors.push("Please provide a valid product slug.");
      } else {
        data.slug = slug;
      }
    }
  } else if (!partial && data.name) {
    const slug = slugify(data.name);

    if (!slug) {
      errors.push("Product name cannot create a valid slug.");
    } else {
      data.slug = slug;
    }
  }

  // Price, original price and stock.
  const numericFields = ["price", "originalPrice", "stock"] as const;

  for (const key of numericFields) {
    if (!has(key)) {
      if (!partial) data[key] = null;
      continue;
    }

    const value = input[key];

    if (value === null) {
      data[key] = null;
      continue;
    }

    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < 0
    ) {
      errors.push(`${key} must be a non-negative number or null.`);
      continue;
    }

    if (key === "stock" && !Number.isInteger(value)) {
      errors.push("stock must be a whole number.");
      continue;
    }

    data[key] = value;
  }

  // Ingredients.
  if (has("ingredients")) {
    if (
      !Array.isArray(input.ingredients) ||
      input.ingredients.length > 50 ||
      !input.ingredients.every(
        (item) => typeof item === "string" && item.trim().length <= 100
      )
    ) {
      errors.push("ingredients must be an array of up to 50 text values.");
    } else {
      data.ingredients = input.ingredients
        .map((item: string) => item.trim())
        .filter(Boolean);
    }
  } else if (!partial) {
    data.ingredients = [];
  }

  // Main product image.
  if (has("image") || !partial) {
    if (
      typeof input.image !== "string" ||
      !isValidImage(input.image.trim())
    ) {
      errors.push("image must be a valid HTTPS or local image path.");
    } else {
      data.image = input.image.trim();
    }
  }

  // Additional product images.
  if (has("images")) {
    if (
      !Array.isArray(input.images) ||
      input.images.length > 8 ||
      !input.images.every(
        (item) =>
          typeof item === "string" && isValidImage(item.trim())
      )
    ) {
      errors.push("images must contain up to 8 valid image paths.");
    } else {
      data.images = [...new Set(
        input.images.map((item: string) => item.trim())
      )];
    }
  } else if (!partial && data.image) {
    data.images = [data.image];
  }

  // Boolean fields.
  for (const key of ["isFeatured", "isActive"] as const) {
    if (!has(key)) {
      if (!partial) data[key] = false;
      continue;
    }

    if (typeof input[key] !== "boolean") {
      errors.push(`${key} must be true or false.`);
      continue;
    }

    data[key] = input[key];
  }

  // Keep the primary image in the additional images list on creation
  // or when both fields are explicitly supplied.
  if (
    data.image &&
    data.images &&
    !data.images.includes(data.image)
  ) {
    data.images = [data.image, ...data.images].slice(0, 8);
  }

  return { data, errors };
}