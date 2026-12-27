import { menuMetadata } from "@/lib/page-title";

export const metadata = menuMetadata("/admin/audit-logs");

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
