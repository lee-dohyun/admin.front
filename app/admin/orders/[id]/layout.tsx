import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return { title: pageTitle(`주문 #${id}`) };
}

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
