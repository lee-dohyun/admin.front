import type { Metadata } from "next";
import { pageTitle } from "@/lib/page-title";
import ProductForm from "../../ProductForm";
import VariantManager from "../../VariantManager";
import PolicyEditor from "../../PolicyEditor";

export const metadata: Metadata = { title: pageTitle("상품 수정") };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const productId = Number(id);
  return (
    <ProductForm productId={productId}>
      <VariantManager productId={productId} />
      <PolicyEditor productId={productId} />
    </ProductForm>
  );
}
