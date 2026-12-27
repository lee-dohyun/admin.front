import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";
import ProductForm from "../ProductForm";

export const metadata: Metadata = { title: pageTitle("상품 추가") };

export default function NewProductPage() {
  return <ProductForm />;
}
