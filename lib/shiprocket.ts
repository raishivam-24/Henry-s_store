
import "server-only";

const SHIPROCKET_BASE_URL =
  "https://apiv2.shiprocket.in/v1/external";

type TokenCache = {
  token: string;
  expiresAt: number;
};

type GlobalWithShiprocketCache = typeof globalThis & {
  __henrysShiprocketTokenCache?: TokenCache;
};

const globalCache = globalThis as GlobalWithShiprocketCache;

export class ShiprocketError extends Error {
  status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = "ShiprocketError";
    this.status = status;
  }
}

type ShiprocketPickupAddress = {
  id?: number | string;
  pickup_location?: string;
  city?: string;
  state?: string;
  pin_code?: string;
  is_primary_location?: number | boolean;
};

export type ShiprocketPickupLocation = {
  id: number;
  name: string;
  city: string;
  state: string;
  pincode: string;
  isPrimary: boolean;
};

function getCredentials() {
  const email = process.env.SHIPROCKET_EMAIL?.trim();
  const password = process.env.SHIPROCKET_PASSWORD;

  if (!email || !password) {
    throw new ShiprocketError(
      "Shiprocket API credentials are not configured. Add SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD to your server environment.",
      503
    );
  }

  return { email, password };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();

  if (!text) return {};

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return {};
  }
}

async function authenticate(forceRefresh = false): Promise<string> {
  const cached = globalCache.__henrysShiprocketTokenCache;

  if (
    !forceRefresh &&
    cached &&
    cached.expiresAt > Date.now() + 60_000
  ) {
    return cached.token;
  }

  const credentials = getCredentials();

  let response: Response;

  try {
    response = await fetch(
      `${SHIPROCKET_BASE_URL}/auth/login`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(credentials),
        cache: "no-store",
      }
    );
  } catch {
    throw new ShiprocketError(
      "Could not connect to Shiprocket authentication service.",
      502
    );
  }

  const data = await readJson(response);

  if (!response.ok) {
    throw new ShiprocketError(
      "Shiprocket authentication failed. Verify the API user credentials.",
      502
    );
  }

  if (!isRecord(data) || typeof data.token !== "string") {
    throw new ShiprocketError(
      "Shiprocket returned an invalid authentication response.",
      502
    );
  }

  // Shiprocket documents a 10-day token validity.
  // Refresh slightly before that period expires.
  globalCache.__henrysShiprocketTokenCache = {
    token: data.token,
    expiresAt: Date.now() + 9 * 24 * 60 * 60 * 1000,
  };

  return data.token;
}

export async function shiprocketRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  if (!path.startsWith("/")) {
    throw new ShiprocketError("Invalid Shiprocket API path.", 400);
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const token = await authenticate(attempt > 0);
    const headers = new Headers(options.headers);

    headers.set("Authorization", `Bearer ${token}`);

    if (options.body !== undefined) {
      headers.set("Content-Type", "application/json");
    }

    let response: Response;

    try {
      response = await fetch(
        `${SHIPROCKET_BASE_URL}${path}`,
        {
          ...options,
          headers,
          cache: "no-store",
        }
      );
    } catch {
      throw new ShiprocketError(
        "Could not communicate with Shiprocket.",
        502
      );
    }

    if (response.status === 401 && attempt === 0) {
      globalCache.__henrysShiprocketTokenCache = undefined;
      continue;
    }

    const data = await readJson(response);

    if (!response.ok) {
      const status = response.status === 429 ? 429 : 502;

      throw new ShiprocketError(
        response.status === 429
          ? "Shiprocket rate limit reached. Please try again shortly."
          : "Shiprocket rejected the API request. Check the account and API permissions.",
        status
      );
    }

    return data as T;
  }

  throw new ShiprocketError(
    "Shiprocket authentication could not be refreshed.",
    502
  );
}

export async function getShiprocketPickupLocations(): Promise<
  ShiprocketPickupLocation[]
> {
  const result = await shiprocketRequest<unknown>(
    "/settings/company/pickup"
  );

  if (!isRecord(result) || !isRecord(result.data)) {
    throw new ShiprocketError(
      "Shiprocket returned an unexpected pickup-location response."
    );
  }

  const addresses = result.data.shipping_address;

  if (!Array.isArray(addresses)) {
    throw new ShiprocketError(
      "No valid pickup-location data was returned by Shiprocket."
    );
  }

  return addresses
    .filter(
      (address): address is ShiprocketPickupAddress =>
        isRecord(address) &&
        (typeof address.id === "number" ||
          typeof address.id === "string") &&
        typeof address.pickup_location === "string"
    )
    .map((address) => ({
      id: Number(address.id),
      name: address.pickup_location || "",
      city: address.city || "",
      state: address.state || "",
      pincode: address.pin_code || "",
      isPrimary:
        address.is_primary_location === 1 ||
        address.is_primary_location === true,
    }))
    .filter(
      (address) =>
        Number.isFinite(address.id) &&
        address.name.length > 0
    );
}
