import Link from "next/link";

export function AdminNavigation({
  active,
  failedDeliveries = 0,
}: {
  active: "schedule" | "settings" | "delivery";
  failedDeliveries?: number;
}) {
  return (
    <nav className="adminNavigation" aria-label="Разделы админки">
      <Link className={active === "schedule" ? "active" : undefined} href="/admin">
        Расписание
      </Link>
      <Link className={active === "settings" ? "active" : undefined} href="/admin/settings">
        Настройки
      </Link>
      <Link className={active === "delivery" ? "active" : undefined} href="/admin/delivery">
        Журнал доставки
        {failedDeliveries > 0 && <b>{failedDeliveries}</b>}
      </Link>
    </nav>
  );
}
