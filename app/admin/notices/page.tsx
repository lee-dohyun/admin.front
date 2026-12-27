import PostManager from "@/components/PostManager";
import { menuMetadata } from "@/lib/page-title";

export const metadata = menuMetadata("/admin/notices");

export default function AdminNoticesPage() {
  return <PostManager kind="notices" />;
}
