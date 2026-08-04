import Link from "next/link";

export function AdminBrand() {
  return (
    <Link className="adminBrand navBrand" href="/" aria-label="Pilates by Anastasia — на главную">
      <span className="brandWord">Pilates</span>
      <span className="brandBy">by Anastasia</span>
    </Link>
  );
}
