import { menuMetadata } from "@/lib/page-title";

export const metadata = menuMetadata("/admin/categories");

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
