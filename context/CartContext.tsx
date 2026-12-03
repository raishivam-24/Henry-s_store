
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type CartItem = {
  id: string;
  name: string;
  image: string;
  price: number;
  stock: number;
  quantity: number;
  category: string;
};

type CartContextType = {
  items: CartItem[];
  ready: boolean;
  addItem: (
    item: Omit<CartItem, "quantity">,
    quantity?: number
  ) => boolean;
  updateQuantity: (id: string, quantity: number) => void;
  removeItem: (id: string) => void;
  clearCart: () => void;
  totalItems: number;
  subtotal: number;
};

type AuthResponse = {
  success?: boolean;
  user?: {
    id: string;
    role: "customer" | "admin";
  };
};

type CartOwner =
  | { type: "unknown" }
  | { type: "guest" }
  | { type: "customer"; userId: string }
  | { type: "admin" };

const CartContext = createContext<CartContextType | null>(null);

const LEGACY_ACTIVE_KEY = "henrys-store-cart";
const GUEST_KEY = "henrys-store-guest-cart";
const USER_KEY_PREFIX = "henrys-store-cart-user-";

function getUserCartKey(userId: string) {
  return `${USER_KEY_PREFIX}${userId}`;
}

function readCart(key: string): CartItem[] {
  try {
    const raw = localStorage.getItem(key);

    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);

    if (!Array.isArray(parsed)) return [];

    return parsed.filter((item): item is CartItem => {
      return (
        item !== null &&
        typeof item === "object" &&
        typeof item.id === "string" &&
        typeof item.name === "string" &&
        typeof item.image === "string" &&
        typeof item.category === "string" &&
        typeof item.price === "number" &&
        Number.isFinite(item.price) &&
        typeof item.stock === "number" &&
        Number.isInteger(item.stock) &&
        typeof item.quantity === "number" &&
        Number.isInteger(item.quantity) &&
        item.quantity > 0
      );
    });
  } catch {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore browser storage errors.
    }

    return [];
  }
}

function mergeCarts(
  savedCart: CartItem[],
  guestCart: CartItem[]
): CartItem[] {
  const result = new Map<string, CartItem>();

  for (const item of savedCart) {
    result.set(item.id, { ...item });
  }

  for (const item of guestCart) {
    const existing = result.get(item.id);

    if (!existing) {
      result.set(item.id, { ...item });
    } else {
      result.set(item.id, {
        ...existing,
        quantity: Math.min(
          existing.quantity + item.quantity,
          Math.max(existing.stock, item.stock)
        ),
      });
    }
  }

  return Array.from(result.values());
}

export function CartProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);

  const itemsRef = useRef<CartItem[]>([]);
  const ownerRef = useRef<CartOwner>({ type: "unknown" });

  const readyRef = useRef(false);
  const syncQueueRef = useRef<Promise<void>>(Promise.resolve());

  // Update the active cart and persist it only to its owner's key.
  // A null storage key is used for admin and unknown sessions.
  const commitCart = useCallback(
    (nextItems: CartItem[], storageKey: string | null) => {
      itemsRef.current = nextItems;
      setItems(nextItems);

      if (storageKey) {
        try {
          localStorage.setItem(
            storageKey,
            JSON.stringify(nextItems)
          );
        } catch (error) {
          console.error("Cart persistence failed:", error);
        }
      }
    },
    []
  );

  const saveCustomerCart = useCallback(
    (userId: string) => {
      try {
        localStorage.setItem(
          getUserCartKey(userId),
          JSON.stringify(itemsRef.current)
        );
      } catch (error) {
        console.error("Could not save customer cart:", error);
      }
    },
    []
  );

  const syncAuthentication = useCallback(async () => {
    const previousOwner = ownerRef.current;

    try {
      const response = await fetch("/api/auth/me", {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });

      const data: AuthResponse = await response
        .json()
        .catch(() => ({}));

      // No authenticated session: switch to the isolated guest cart.
      if (response.status === 401) {
        if (previousOwner.type === "customer") {
          saveCustomerCart(previousOwner.userId);
        }

        ownerRef.current = { type: "guest" };

        commitCart(
          readCart(GUEST_KEY),
          GUEST_KEY
        );

        return;
      }

      // A server/network failure is not proof of a guest session.
      if (!response.ok) {
        throw new Error("Could not verify the active account.");
      }

      if (
        !data.success ||
        !data.user?.id ||
        (data.user.role !== "customer" &&
          data.user.role !== "admin")
      ) {
        throw new Error("Invalid authentication response.");
      }

      // Administrators must never inherit a customer or guest cart.
      if (data.user.role === "admin") {
        if (previousOwner.type === "customer") {
          saveCustomerCart(previousOwner.userId);
        }

        ownerRef.current = { type: "admin" };

        commitCart([], null);

        return;
      }

      const nextUserId = data.user.id;

      // The same customer is still logged in.
      if (
        previousOwner.type === "customer" &&
        previousOwner.userId === nextUserId
      ) {
        return;
      }

      // Save the previous customer's cart before switching accounts.
      if (previousOwner.type === "customer") {
        saveCustomerCart(previousOwner.userId);
      }

      const customerStorageKey = getUserCartKey(nextUserId);

      const savedCustomerCart = readCart(customerStorageKey);
      const guestCart = readCart(GUEST_KEY);

      // Only anonymous guest items and this customer's own
      // saved items are combined.
      const restoredCart = mergeCarts(
        savedCustomerCart,
        guestCart
      );

      ownerRef.current = {
        type: "customer",
        userId: nextUserId,
      };

      // Persist to the authenticated customer's private cart key.
      commitCart(restoredCart, customerStorageKey);

      // Guest items have now been transferred to this customer.
      localStorage.removeItem(GUEST_KEY);
    } catch (error) {
      // Preserve the previous customer's cart before failing closed.
      if (previousOwner.type === "customer") {
        saveCustomerCart(previousOwner.userId);
      }

      ownerRef.current = { type: "unknown" };

      // Never expose a previous account's cart on an uncertain session.
      commitCart([], null);

      console.error("Cart authentication sync failed:", error);
    } finally {
      if (!readyRef.current) {
        readyRef.current = true;
        setReady(true);
      }
    }
  }, [commitCart, saveCustomerCart]);

  const queueAuthenticationSync = useCallback(() => {
    syncQueueRef.current = syncQueueRef.current
      .catch(() => undefined)
      .then(syncAuthentication);
  }, [syncAuthentication]);

  useEffect(() => {
    // The old ACTIVE_KEY was shared between every account.
    // Its owner cannot be verified, so it must not be restored.
    try {
      localStorage.removeItem(LEGACY_ACTIVE_KEY);
    } catch {
      // Ignore browser storage errors.
    }

    void queueAuthenticationSync();

    const handleAuthChange = () => {
      void queueAuthenticationSync();
    };

    window.addEventListener(
      "henrys-auth-changed",
      handleAuthChange
    );

    return () => {
      window.removeEventListener(
        "henrys-auth-changed",
        handleAuthChange
      );
    };
  }, [queueAuthenticationSync]);

  const addItem = useCallback(
    (
      item: Omit<CartItem, "quantity">,
      quantity = 1
    ): boolean => {
      // Only authenticated customer accounts may use this cart.
      const owner = ownerRef.current;

      if (owner.type !== "customer") return false;

      if (
        !item.id ||
        !Number.isFinite(item.price) ||
        item.price <= 0 ||
        !Number.isInteger(item.stock) ||
        item.stock <= 0 ||
        !Number.isInteger(quantity) ||
        quantity < 1
      ) {
        return false;
      }

      const current = itemsRef.current;

      const existing = current.find(
        (entry) => entry.id === item.id
      );

      const nextQuantity =
        (existing?.quantity ?? 0) + quantity;

      if (nextQuantity > item.stock) return false;

      const nextItems = existing
        ? current.map((entry) =>
            entry.id === item.id
              ? { ...entry, ...item, quantity: nextQuantity }
              : entry
          )
        : [...current, { ...item, quantity }];

      commitCart(
        nextItems,
        getUserCartKey(owner.userId)
      );

      return true;
    },
    [commitCart]
  );

  const updateQuantity = useCallback(
    (id: string, quantity: number) => {
      const owner = ownerRef.current;

      if (owner.type !== "customer") return;

      if (!Number.isInteger(quantity) || quantity < 1) return;

      const nextItems = itemsRef.current.map((item) =>
        item.id === id
          ? {
              ...item,
              quantity: Math.min(quantity, item.stock),
            }
          : item
      );

      commitCart(
        nextItems,
        getUserCartKey(owner.userId)
      );
    },
    [commitCart]
  );

  const removeItem = useCallback(
    (id: string) => {
      const owner = ownerRef.current;

      if (owner.type !== "customer") return;

      const nextItems = itemsRef.current.filter(
        (item) => item.id !== id
      );

      commitCart(
        nextItems,
        getUserCartKey(owner.userId)
      );
    },
    [commitCart]
  );

  const clearCart = useCallback(() => {
    const owner = ownerRef.current;

    if (owner.type === "customer") {
      commitCart([], getUserCartKey(owner.userId));
    } else if (owner.type === "guest") {
      commitCart([], GUEST_KEY);
    } else {
      commitCart([], null);
    }
  }, [commitCart]);

  const totalItems = items.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  return (
    <CartContext.Provider
      value={{
        items,
        ready,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        totalItems,
        subtotal,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);

  if (!context) {
    throw new Error("useCart must be used inside CartProvider");
  }

  return context;
}
