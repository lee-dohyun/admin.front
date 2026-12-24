import type { Metadata } from "next";
import { getStaffGuides } from "@/lib/guides";
import GuideList from "./GuideList";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "사용 설명서 | 관리자",
};

export default function AdminGuidesPage() {
  const guides = getStaffGuides();

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 sm:px-6 sm:py-8">
      <header className="mb-6 pb-4" style={{ borderBottom: "1px solid var(--color-divider)" }}>
        <h1 className="text-2xl font-bold m-0">사용 설명서</h1>
        <p className="text-sm text-muted mt-2 mb-0" style={{ wordBreak: "keep-all" }}>
          관리자 전용 기능 사용 설명서입니다. 로그인된 직원에게만 표시됩니다.
        </p>
      </header>
      <GuideList guides={guides} />
    </div>
  );
}
