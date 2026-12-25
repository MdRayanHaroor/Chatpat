export type Diet = "veg" | "egg" | "nonveg";
export type Status = "placed" | "accepted" | "cooking" | "ready" | "served" | "rejected" | "cancelled";
export type Shape = "round" | "square" | "long";
export type RequestKind = "waiter" | "water" | "cutlery" | "bill";
export type PayMethod = "upi" | "cash" | "card";

export type Guest = { id: string; name: string; avatar: string };
export type Fee = { id: string; type: "fee" | "discount"; name: string; kind: "percent" | "flat"; value: number; optional: boolean; on: boolean; amount: number };
export type Bill = { subtotal: number; fees: Fee[]; total: number; waiting: number; paying: string | null };
export type OrderItem = { id: string; name: string; emoji: string; diet: Diet; price: number; qty: number; status: Status; updated_at?: string };
export type Order = { id: string; guest_id: string; note: string; created_at: string; items: OrderItem[] };
export type Payment = { status: "claimed" | "confirmed"; method: PayMethod; amount: number; guest_id: string | null };

export type MenuItem = {
  id: string; name: string; description: string; price: number; diet: Diet; spice: number;
  emoji: string; image_url: string; available: boolean; popular: boolean;
};
export type MenuCategory = { id: string; name: string; emoji: string; items: MenuItem[] };

export type QrResult =
  | { state: "unknown" }
  | { state: "paused"; restaurant: string; emoji: string }
  | { state: "unassigned"; restaurant: string; emoji: string; code: string }
  | {
      state: "ok"; table: string; seated: { name: string; avatar: string }[]; menu: MenuCategory[];
      restaurant: { name: string; emoji: string; tagline: string; theme_color: string; logo_url: string; accepting: boolean };
    };

export type TableState = {
  me: string; session: string; status: "open" | "closed"; table: string; accepting: boolean; paid_method: string | null;
  upi: { id: string; name: string } | null; guests: Guest[]; orders: Order[]; requests: RequestKind[];
  payment: Payment | null; bill: Bill;
};

export type Restaurant = {
  id: string; name: string; emoji: string; tagline: string; theme_color: string; logo_url: string; accepting_orders: boolean;
  upi_id: string; upi_name: string; role: "owner" | "staff";
};
export type DiningTable = { id: string; label: string; seats: number; shape: Shape; x: number; y: number; zone: string };
export type LiveSession = {
  id: string; table_id: string; table_label: string; opened_at: string; guests: Guest[]; orders: Order[];
  requests: { id: string; kind: RequestKind; guest_id: string; created_at: string }[]; payment: Payment | null; bill: Bill;
};
export type Live = { tables: DiningTable[]; sessions: LiveSession[]; today: { total: number; visits: number } };
export type QrCode = {
  id: string; code: string; table_id: string | null; active: boolean; note: string;
  printed_at: string | null; scan_count: number; last_scanned_at: string | null; created_at: string;
};
