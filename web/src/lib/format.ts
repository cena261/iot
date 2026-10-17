// Vietnamese display formats; all times are shown in Asia/Ho_Chi_Minh.
const money = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const dateTime = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" });
const hour = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" });
const dayMonth = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit" });

export const formatMoney = (value: number) => `${money.format(value)} đ`;
export const formatDecimal = (value: number) => decimal.format(value);
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
export const formatHour = (iso: string) => hour.format(new Date(iso));
export const formatDayHour = (iso: string) => `${dayMonth.format(new Date(iso))} ${hour.format(new Date(iso))}`;
export const todayInVietnam = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
