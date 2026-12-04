
"use client";

import { useState } from "react";
import {
  Truck,
  RefreshCw,
  MapPin,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
} from "lucide-react";

type PickupLocation = {
  id: number;
  name: string;
  city: string;
  state: string;
  pincode: string;
  isPrimary: boolean;
};

type ConnectionStatus = "idle" | "loading" | "connected" | "error";

export default function AdminShippingSettings() {
  const [status, setStatus] =
    useState<ConnectionStatus>("idle");

  const [locations, setLocations] =
    useState<PickupLocation[]>([]);

  const [error, setError] = useState("");

  async function testConnection() {
    setStatus("loading");
    setError("");

    try {
      const response = await fetch(
        "/api/admin/shipping/pickup-locations",
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Shiprocket connection failed."
        );
      }

      setLocations(data.pickupLocations || []);
      setStatus("connected");
    } catch (err) {
      setStatus("error");
      setError(
        err instanceof Error
          ? err.message
          : "Could not connect to Shiprocket."
      );
    }
  }

  return (
    <main className="min-h-screen bg-[#F7F8F4] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1200px]">
        <div className="mb-7">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.22em] text-[#71917A]">
            Store operations
          </p>

          <h1 className="text-2xl font-bold tracking-tight text-[#20392E] sm:text-3xl">
            Shipping & Fulfillment
          </h1>

          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#78877B]">
            Connect Shiprocket, verify pickup locations and prepare
            order fulfillment.
          </p>
        </div>

        {/* Provider card */}
        <section className="overflow-hidden rounded-2xl border border-[#E2EAE0] bg-white shadow-sm">
          <div className="flex flex-col justify-between gap-4 border-b border-[#EDF0EA] p-5 sm:flex-row sm:items-center sm:p-6">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EAF3E8] text-[#347C4B]">
                <Truck size={23} />
              </div>

              <div>
                <h2 className="text-base font-bold text-[#294333]">
                  Shiprocket
                </h2>
                <p className="mt-1 text-xs text-[#879487]">
                  Shipping and courier integration
                </p>
              </div>
            </div>

            <span
              className={`inline-flex w-fit items-center gap-2 rounded-full px-3 py-2 text-[10px] font-bold ${
                status === "connected"
                  ? "bg-[#EAF5EA] text-[#327A49]"
                  : status === "error"
                    ? "bg-[#FFF0EF] text-[#B24C4C]"
                    : "bg-[#F1F4EF] text-[#718071]"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  status === "connected"
                    ? "bg-[#42955B]"
                    : status === "error"
                      ? "bg-[#C75D5D]"
                      : "bg-[#91A091]"
                }`}
              />
              {status === "connected"
                ? "Connected"
                : status === "error"
                  ? "Connection failed"
                  : status === "loading"
                    ? "Checking..."
                    : "Not checked"}
            </span>
          </div>

          <div className="p-5 sm:p-6">
            <div className="max-w-2xl">
              <h3 className="text-sm font-bold text-[#36513D]">
                Connect your Shiprocket account
              </h3>

              <p className="mt-2 text-xs leading-6 text-[#78877B]">
                The integration uses a dedicated Shiprocket API user.
                Credentials are read only by the server and are never
                sent to the browser.
              </p>

              <div className="mt-4 rounded-xl border border-[#E4EBE1] bg-[#F8FAF6] p-4">
                <div className="flex items-center gap-2 text-xs font-bold text-[#36513D]">
                  <ShieldCheck size={15} />
                  Required server environment variables
                </div>

                <div className="mt-3 space-y-2 font-mono text-[11px] text-[#55705B]">
                  <p>SHIPROCKET_EMAIL</p>
                  <p>SHIPROCKET_PASSWORD</p>
                </div>

                <p className="mt-3 text-[10px] leading-5 text-[#89968A]">
                  Add these to .env.local for local development and
                  to your deployment environment for production.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void testConnection()}
                disabled={status === "loading"}
                className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#347C4B] px-5 py-3 text-xs font-bold text-white transition hover:bg-[#28673D] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {status === "loading" ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <RefreshCw size={15} />
                )}

                {status === "loading"
                  ? "Testing connection..."
                  : "Test connection and load pickup locations"}
              </button>

              {error && (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#F1D7D7] bg-[#FFF5F5] p-3 text-xs leading-5 text-[#A94444]">
                  <AlertCircle
                    size={16}
                    className="mt-0.5 shrink-0"
                  />
                  <span>{error}</span>
                </div>
              )}

              {status === "connected" && (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#DCEBDD] bg-[#F1F8F0] p-3 text-xs leading-5 text-[#327A49]">
                  <CheckCircle2
                    size={16}
                    className="mt-0.5 shrink-0"
                  />
                  Shiprocket authenticated successfully. Pickup
                  locations were retrieved from the connected account.
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Pickup locations */}
        <section className="mt-6 overflow-hidden rounded-2xl border border-[#E2EAE0] bg-white shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-[#EDF0EA] p-5 sm:p-6">
            <div>
              <h2 className="text-sm font-bold text-[#294333]">
                Registered pickup locations
              </h2>
              <p className="mt-1 text-xs text-[#879487]">
                Addresses configured in the Shiprocket account
              </p>
            </div>

            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF3E8] text-[#347C4B]">
              <MapPin size={19} />
            </div>
          </div>

          <div className="p-5 sm:p-6">
            {status !== "connected" ? (
              <div className="py-8 text-center">
                <MapPin
                  size={25}
                  className="mx-auto text-[#A0ADA0]"
                />
                <p className="mt-3 text-xs font-semibold text-[#647568]">
                  Pickup locations will appear here
                </p>
                <p className="mt-1 text-[11px] text-[#929D91]">
                  Connect Shiprocket to retrieve the registered addresses.
                </p>
              </div>
            ) : locations.length === 0 ? (
              <div className="rounded-xl bg-[#F8FAF6] px-4 py-8 text-center">
                <MapPin
                  size={23}
                  className="mx-auto text-[#A0ADA0]"
                />
                <p className="mt-3 text-xs font-semibold text-[#647568]">
                  No pickup locations found
                </p>
                <p className="mt-1 text-[11px] text-[#929D91]">
                  Add and verify a pickup address in the Shiprocket panel.
                </p>
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {locations.map((location) => (
                  <article
                    key={location.id}
                    className="rounded-xl border border-[#E4EBE1] bg-[#FBFCFA] p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-bold text-[#36513D]">
                          {location.name}
                        </h3>

                        <p className="mt-2 text-xs text-[#718073]">
                          {location.city}, {location.state}
                        </p>

                        <p className="mt-1 text-xs text-[#718073]">
                          PIN: {location.pincode || "Not provided"}
                        </p>
                      </div>

                      {location.isPrimary && (
                        <span className="shrink-0 rounded-full bg-[#EAF5EA] px-2.5 py-1 text-[9px] font-bold text-[#327A49]">
                          Primary
                        </span>
                      )}
                    </div>

                    <p className="mt-3 border-t border-[#E8EEE5] pt-3 text-[10px] text-[#97A197]">
                      Pickup location ID: {location.id}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        <p className="mt-5 text-[10px] leading-5 text-[#929D91]">
          Shipment booking is not enabled yet. The store owner must
          confirm packed parcel weight and dimensions before live
          shipments can be created.
        </p>
      </div>
    </main>
  );
}
