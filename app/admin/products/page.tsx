"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BlueprintCorners, Button, Input, Table, Tag } from "@posselect/ui";
import CsvImportModal from "./CsvImportModal";
import { PRODUCT_PAGE_SIZE, PRODUCT_STATUS_LABEL, type ProductStatus } from "@/lib/products";

type ProductSummary = {
  id: number;
  name: string;
  price: number;
  stockQuantity: number;
  thumbnailUrl: string | null;
  status: ProductStatus;
  sellerId: number;
  sellerName: string;
};

// 파트너가 임시저장한 상품(미공개)과 판매 중 상품을 구별해 보기 위한 필터(admin.front#50).
const FILTERS: { value: string; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "LIVE", label: "판매 중" },
  { value: "DRAFT", label: "미공개" },
  { value: "PAUSED", label: "판매 중지" },
  { value: "ARCHIVED", label: "보관" },
];

export default function AdminProductsPage() {
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [filter, setFilter] = useState("ALL");
  // 입력 중인 검색어(keyword)와 실제로 조회한 검색어(q)를 나눈다 — 「검색」을 눌러야 조회한다.
  const [keyword, setKeyword] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [error, setError] = useState("");
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);

  // 삭제·CSV 등록 뒤 목록을 다시 읽는다: reloadKey 를 올리면 아래 effect 가 다시 돈다.
  const [reloadKey, setReloadKey] = useState(0);
  const load = () => {
    setError("");
    setReloadKey((k) => k + 1);
  };
  // 필터를 바꾸면 오류를 지운다 — effect 안에서 동기 setState 로 하지 않고 바꾸는 곳(핸들러)에서 한다
  // (react-hooks/set-state-in-effect, gateway#286).
  const changeFilter = (value: string) => {
    setFilter(value);
    setPage(0);
    setError("");
  };
  const search = (value: string) => {
    setQ(value.trim());
    setPage(0);
    setError("");
  };
  const goToPage = (next: number) => {
    setPage(next);
    setError("");
  };

  useEffect(() => {
    let stale = false;
    const query = new URLSearchParams({ status: filter, page: String(page) });
    if (q) query.set("q", q);
    fetch(`/api/admin/products?${query}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const list = await res.json();
        if (stale) return;
        const total = Number(res.headers.get("X-Total-Count") ?? list.length);
        // 마지막 쪽의 마지막 상품을 지우면 빈 쪽이 된다 — 남아 있는 마지막 쪽으로 옮긴다.
        if (list.length === 0 && page > 0 && total > 0) {
          setPage(Math.min(page - 1, Math.ceil(total / PRODUCT_PAGE_SIZE) - 1));
          return;
        }
        setProducts(list);
        setTotalCount(total);
      })
      .catch(() => {
        if (stale) return;
        setProducts([]);
        setTotalCount(0);
        setError("상품 목록을 불러오지 못했습니다.");
      });
    return () => {
      stale = true;
    };
  }, [filter, q, page, reloadKey]);

  const handleDelete = async (id: number) => {
    if (!confirm("이 상품을 삭제하시겠습니까?")) return;
    await fetch(`/api/admin/products/${id}`, { method: "DELETE" });
    load();
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PRODUCT_PAGE_SIZE));

  return (
    <main className="max-w-4xl mx-auto p-8">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">상품 관리</h1>
        <div className="flex gap-2">
          <button 
            className="btn btn-ghost border border-[var(--color-divider)]"
            onClick={() => setIsCsvModalOpen(true)}
          >
            CSV 대량 등록
          </button>
          <Link href="/admin/products/new" className="btn btn-primary blueprint">
            <BlueprintCorners />
            상품 추가
          </Link>
        </div>
      </div>
      <div className="flex gap-2 mb-4">
        {FILTERS.map((f) => (
          <Button
            key={f.value}
            variant={filter === f.value ? "primary" : "secondary"}
            onClick={() => changeFilter(f.value)}
          >
            {f.label}
          </Button>
        ))}
      </div>
      <form
        role="search"
        className="flex items-center gap-2 mb-4"
        onSubmit={(e) => {
          e.preventDefault();
          search(keyword);
        }}
      >
        <Input
          aria-label="상품 이름 검색"
          placeholder="상품 이름"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
        <Button type="submit" variant="secondary">
          검색
        </Button>
        {!error && (
          <span className="text-sm" style={{ whiteSpace: "nowrap" }}>
            총 {totalCount.toLocaleString()}건
          </span>
        )}
      </form>
      {error && (
        <p className="text-sm mb-3" style={{ color: "var(--color-danger)" }}>
          {error}
        </p>
      )}
      <Table>
        <thead>
          <tr>
            <th>상태</th>
            <th>이름</th>
            <th>판매자</th>
            <th>가격</th>
            <th>재고</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {products.map((p) => (
            <tr key={p.id}>
              <td>
                <Tag variant={PRODUCT_STATUS_LABEL[p.status]?.variant ?? "neutral"}>
                  {PRODUCT_STATUS_LABEL[p.status]?.label ?? p.status}
                </Tag>
              </td>
              <td>{p.name}</td>
              <td>{p.sellerName}</td>
              <td>{p.price.toLocaleString()}원</td>
              <td>{p.stockQuantity}</td>
              <td className="text-right">
                <Link href={`/admin/products/${p.id}/edit`} className="btn btn-ghost">
                  수정
                </Link>
                <button
                  onClick={() => handleDelete(p.id)}
                  className="btn btn-ghost"
                  style={{ color: "var(--color-danger)" }}
                >
                  삭제
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 mt-4">
          <Button type="button" variant="secondary" disabled={page <= 0} onClick={() => goToPage(page - 1)}>
            이전
          </Button>
          <span className="text-sm">
            {page + 1} / {totalPages}
          </span>
          <Button
            type="button"
            variant="secondary"
            disabled={page + 1 >= totalPages}
            onClick={() => goToPage(page + 1)}
          >
            다음
          </Button>
        </div>
      )}

      <CsvImportModal 
        isOpen={isCsvModalOpen} 
        onClose={() => setIsCsvModalOpen(false)} 
        onSuccess={() => load()} 
      />
    </main>
  );
}
