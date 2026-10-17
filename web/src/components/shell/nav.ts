export type NavItem = { href: string; label: string; icon: "overview" | "products" | "orders" | "devices" | "alerts" };

export const NAV: NavItem[] = [
  { href: "/", label: "Tổng quan", icon: "overview" },
  { href: "/products", label: "Sản phẩm", icon: "products" },
  { href: "/orders", label: "Đơn hàng", icon: "orders" },
  { href: "/devices", label: "Thiết bị", icon: "devices" },
  { href: "/alerts", label: "Cảnh báo", icon: "alerts" },
];

// The control GUI of the reference design stays in Node-RED Dashboard.
export const CONTROL_URL = "http://127.0.0.1:1880/dashboard/operations";
