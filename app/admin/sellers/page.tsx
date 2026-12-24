"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AdminPageHeader,
  AdminPanel,
  AdminViewTabs,
  Button,
  EmptyState,
  Field,
  Input,
  SkeletonBlock,
  Table,
  Tag,
} from "@posselect/ui";
import { SELLER_STATUS_LABEL, type SellerStatus } from "@/lib/sellers";

type SellerSummary = { id: number; name: string; status: SellerStatus; type: string; createdAt: string };

type FetchState = {
  key: string;
  items: SellerSummary[];
  error: string;
};

// 기본은 "심사 요청" — 담당자가 처리해야 할 것부터 보인다(#23 심사 큐).
const FILTERS: { value: string; label: string }[] = [
  { value: "SUBMITTED", label: "심사 요청" },
  { value: "IN_REVIEW", label: "심사 중" },
  { value: "ACTIVE", label: "운영 중" },
  { value: "SUSPENDED", label: "정지" },
  { value: "REJECTED", label: "반려" },
  { value: "DRAFT", label: "작성 중" },
  { value: "ALL", label: "전체" },
];

const FILTER_VALUES = new Set(FILTERS.map((f) => f.value));

const EMPTY_NEW = {
  name: "",
  businessRegistrationNo: "",
  mailOrderSalesNo: "",
  representativeName: "",
  address: "",
  phone: "",
  email: "",
};

function parseFilter(raw: string | null): string {
  return raw && FILTER_VALUES.has(raw) ? raw : "SUBMITTED";
}

function buildHref(status: string): string {
  return status === "SUBMITTED" ? "/admin/sellers" : `/admin/sellers?status=${status}`;
}

function EmptyStoreIcon() {
  return (
    <svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="M4 10v11h16V10M3 10l2-7h14l2 7zM10 21v-6h4v6" />
    </svg>
  );
}

function SellersFallback() {
  return (
    <div>
      <AdminPageHeader
        title="판매자 관리"
        description="입점 신청 판매자를 심사하고 신규 판매자를 등록합니다."
      />
      <AdminPanel>
        <div className="admin-stack" role="status" aria-label="불러오는 중">
          <SkeletonBlock className="skeleton-line" style={{ width: "40%" }} />
          <SkeletonBlock className="skeleton-line" />
          <SkeletonBlock className="skeleton-line" />
        </div>
      </AdminPanel>
    </div>
  );
}

/**
 * 판매자 관리(admin.front#23) — 입점 심사 큐 + 신규 판매자 등록.
 * 파트너 셀프 가입이 없어(partner realm 셀프 가입 off) 입점 신청은 담당자가 대신 등록한다:
 * 등록(작성 중) → 심사 요청 → 심사 시작 → 승인/반려 → 승인 뒤 상세에서 파트너 계정 발급.
 */
export default function SellersPage() {
  return (
    <Suspense fallback={<SellersFallback />}>
      <SellersContent />
    </Suspense>
  );
}

function SellersContent() {
  const searchParams = useSearchParams();
  const filter = parseFilter(searchParams.get("status"));
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<FetchState | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(EMPTY_NEW);
  const [createError, setCreateError] = useState("");

  const requestKey = `${filter}|${reloadKey}`;
  const loading = result?.key !== requestKey;
  const items = result?.key === requestKey ? result.items : [];
  const error = result?.key === requestKey ? result.error : "";

  useEffect(() => {
    let stale = false;
    fetch(`/api/admin/sellers?status=${filter}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const list = (await res.json()) as SellerSummary[];
        if (!stale) setResult({ key: requestKey, items: list, error: "" });
      })
      .catch(() => {
        if (!stale) setResult({ key: requestKey, items: [], error: "판매자 목록을 불러오지 못했습니다." });
      });
    return () => {
      stale = true;
    };
  }, [filter, reloadKey, requestKey]);

  const create = async () => {
    setCreateError("");
    const missing = (
      ["name", "businessRegistrationNo", "representativeName", "address", "phone", "email"] as const
    ).filter((k) => !form[k].trim());
    if (missing.length) {
      return setCreateError("필수 항목(상호·사업자등록번호·대표자·주소·전화·이메일)을 모두 입력해 주세요.");
    }
    const res = await fetch("/api/admin/sellers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, mailOrderSalesNo: form.mailOrderSalesNo.trim() || null }),
    });
    if (!res.ok) return setCreateError("등록에 실패했습니다. 입력값을 확인해 주세요.");
    const saved = await res.json();
    window.location.href = `/admin/sellers/${saved.id}`;
  };

  const input = (key: keyof typeof EMPTY_NEW, label: string, required = true) => (
    <Field label={label} required={required}>
      <Input value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </Field>
  );

  const tabs = FILTERS.map((f) => ({ label: f.label, href: buildHref(f.value) }));
  const currentTabHref = buildHref(filter);

  return (
    <div className="admin-stack">
      <AdminPageHeader
        title="판매자 관리"
        description="입점 신청 판매자를 심사하고 신규 판매자를 등록합니다."
        actions={
          <Button type="button" variant="primary" onClick={() => setCreating((v) => !v)}>
            {creating ? "등록 닫기" : "신규 판매자 등록"}
          </Button>
        }
      />

      {creating && (
        <AdminPanel title="신규 판매자 등록">
          <div className="admin-stack">
            <p className="m-0 text-sm text-muted">
              사업자등록증과 같은 정보로 입력하세요. 등록하면 &quot;작성 중&quot; 상태로 만들어집니다.
            </p>
            <div className="admin-form">
              {input("name", "상호")}
              {input("businessRegistrationNo", "사업자등록번호")}
              {input("mailOrderSalesNo", "통신판매업 신고번호", false)}
              {input("representativeName", "대표자")}
              <div className="wide">{input("address", "사업장 주소")}</div>
              {input("phone", "전화번호")}
              {input("email", "이메일 (파트너 로그인 아이디가 됩니다)")}
            </div>
            {createError && (
              <p role="alert" className="m-0 text-sm" style={{ color: "var(--color-danger)" }}>
                {createError}
              </p>
            )}
            <div>
              <Button type="button" variant="primary" onClick={create}>
                등록
              </Button>
            </div>
          </div>
        </AdminPanel>
      )}

      <AdminPanel flush>
        <AdminViewTabs
          tabs={tabs}
          currentHref={currentTabHref}
          label="판매자 상태별 보기"
          linkComponent={Link}
        />

        {loading && (
          <div className="admin-panel-body" role="status" aria-label="불러오는 중">
            <div className="admin-stack">
              <SkeletonBlock className="skeleton-line" />
              <SkeletonBlock className="skeleton-line" />
              <SkeletonBlock className="skeleton-line" />
            </div>
          </div>
        )}

        {!loading && error && (
          <div className="admin-panel-body" role="alert">
            <div className="admin-stack" style={{ alignItems: "flex-start" }}>
              <p className="m-0" style={{ color: "var(--color-danger)" }}>
                {error}
              </p>
              <Button type="button" variant="secondary" onClick={() => setReloadKey((k) => k + 1)}>
                다시 시도
              </Button>
            </div>
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <div className="admin-panel-body">
            <EmptyState
              icon={<EmptyStoreIcon />}
              title="해당 상태의 판매자가 없습니다"
              description="다른 상태 탭을 선택해 판매자 목록을 확인해 보세요."
            />
          </div>
        )}

        {!loading && !error && items.length > 0 && (
          <>
            <Table className="admin-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>상호</th>
                  <th>상태</th>
                  <th>유형</th>
                  <th>등록일</th>
                </tr>
              </thead>
              <tbody>
                {items.map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontVariantNumeric: "tabular-nums" }}>{s.id}</td>
                    <td className="admin-truncate">
                      <Link href={`/admin/sellers/${s.id}`}>{s.name}</Link>
                    </td>
                    <td>
                      <Tag variant={SELLER_STATUS_LABEL[s.status]?.variant ?? "neutral"}>
                        {SELLER_STATUS_LABEL[s.status]?.label ?? s.status}
                      </Tag>
                    </td>
                    <td>{s.type === "FIRST_PARTY" ? "자사" : "공급사"}</td>
                    <td>{new Date(s.createdAt).toLocaleDateString("ko-KR")}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="admin-list-foot">
              <span className="text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
                총 {items.length.toLocaleString("ko-KR")}건
              </span>
            </div>
          </>
        )}
      </AdminPanel>
    </div>
  );
}
