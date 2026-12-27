import PostManager from "@/components/PostManager";
import { menuMetadata } from "@/lib/page-title";

export const metadata = menuMetadata("/admin/faqs");

export default function AdminFaqsPage() {
  return <PostManager kind="faqs" />;
}
