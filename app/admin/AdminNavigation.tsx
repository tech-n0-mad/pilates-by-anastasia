import type { AdminMessages } from "@/messages/admin";
import Link from "next/link";

export function AdminNavigation({
  active,
  copy,
  failedDeliveries = 0,
}: {
  copy: AdminMessages;
  active: "schedule" | "settings" | "delivery";
  failedDeliveries?: number;
}) {
  return (
    <nav className="adminNavigation" aria-label={copy.navigation}>
      <Link className={active === "schedule" ? "active" : undefined} aria-current={active === "schedule" ? "page" : undefined} href="/admin">
        {copy.schedule}
      </Link>
      <Link className={active === "settings" ? "active" : undefined} aria-current={active === "settings" ? "page" : undefined} href="/admin/settings">
        {copy.settings}
      </Link>
      <Link className={active === "delivery" ? "active" : undefined} aria-current={active === "delivery" ? "page" : undefined} href="/admin/delivery">
        {copy.delivery}
        {failedDeliveries > 0 && <b>{failedDeliveries}</b>}
      </Link>
    </nav>
  );
}
