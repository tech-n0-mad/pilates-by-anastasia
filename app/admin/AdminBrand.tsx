import type { AdminMessages } from "@/messages/admin";
import Link from "next/link";

export function AdminBrand({ copy }: { copy: AdminMessages }) {
  return (
    <Link className="adminBrand navBrand" href="/" aria-label={copy.home}>
      <span className="brandWord">Pilates</span>
      <span className="brandBy">by Anastasia</span>
    </Link>
  );
}
