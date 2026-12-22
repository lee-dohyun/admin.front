"use client";

import { useEffect, useState } from "react";
import { Button, Table, Tag } from "@posselect/ui";
import {
  BUSINESS_INQUIRY_STATUSES,
  BUSINESS_INQUIRY_STATUS_LABEL,
  BUSINESS_INQUIRY_TYPES,
  BUSINESS_INQUIRY_TYPE_LABEL,
  type BusinessInquiry,
  type BusinessInquiryStatus,
  type BusinessInquiryType,
} from "@/lib/business-inquiries";
import { DEFAULT_PAGE_SIZE } from "@/lib/inquiries";

const SELECT_CLASS = "rounded border border-gray-300 bg-white p-2 text-sm";

/** 비로그인 방문자가 www.posselect.com/partners·/ads 에 남긴 문의의 조회·처리 상태 관리(gateway#412). */
export default function AdminBusinessInquiriesPage() {
  const [type, setType] = useState<"" | BusinessInquiryType>("");
  const [status, setStatus] = useState<"" | BusinessInquiryStatus>("");
  const [page, setPage] = useState(0);

  const [inquiries, setInquiries] = useState<BusinessInquiry[] | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const startLoading = () => {
    setLoading(true);
    setError("");
  };

  useEffect(() => {
    let stale = false;
    const qs = new URLSearchParams({ page: String(page), size: String(DEFAULT_PAGE_SIZE) });
    if (type) qs.set("type", type);
    if (status) qs.set("status", status);
    fetch(`/api/admin/business-inquiries?${qs}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(res.status === 403 ? "권한이 없습니다." : "문의 목록을 불러오지 못했습니다.");
        }
        const list = (await res.json()) as BusinessInquiry[];
        if (stale) return;
        setInquiries(list);
        setTotalCount(Number(res.headers.get("X-Total-Count") ?? list.length));
      })
      .catch((e: Error) => {
        if (stale) return;
        setError(e.message);
        setInquiries(null);
      })
      .finally(() => {
        if (!stale) setLoading(false);
      });
    return () => {
      stale = true;
    };
  }, [type, status, page]);

  const changeStatus = async (inquiry: BusinessInquiry, next: BusinessInquiryStatus) => {
    setBusyId(inquiry.publicId);
    setError("");
    try {
      const res = await fetch(`/api/admin/business-inquiries/${inquiry.publicId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) throw new Error();
      const updated = (await res.json()) as BusinessInquiry;
      setInquiries((prev) => prev?.map((i) => (i.publicId === updated.publicId ? updated : i)) ?? null);
    } catch {
      setError("처리 상태를 바꾸지 못했습니다.");
    } finally {
      setBusyId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / DEFAULT_PAGE_SIZE));

  return (
    <main className="max-w-6xl mx-auto p-6">
      <div className="flex items-baseline justify-between mb-4 flex-wrap gap-2">
        <h1 className="text-2xl font-bold">입점·광고 문의</h1>
        {!loading && inquiries && (
          <span className="text-sm text-gray-600">총 {totalCount.toLocaleString()}건</span>
        )}
      </div>

      <div className="flex gap-4 mb-4 flex-wrap text-sm">
        <label>
          종류{" "}
          <select
            className={SELECT_CLASS}
            value={type}
            onChange={(e) => {
              startLoading();
              setType(e.target.value as "" | BusinessInquiryType);
              setPage(0);
            }}
          >
            <option value="">전체</option>
            {BUSINESS_INQUIRY_TYPES.map((t) => (
              <option key={t} value={t}>
                {BUSINESS_INQUIRY_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <label>
          상태{" "}
          <select
            className={SELECT_CLASS}
            value={status}
            onChange={(e) => {
              startLoading();
              setStatus(e.target.value as "" | BusinessInquiryStatus);
              setPage(0);
            }}
          >
            <option value="">전체</option>
            {BUSINESS_INQUIRY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {BUSINESS_INQUIRY_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <p role="alert" className="mb-4" style={{ color: "var(--color-danger)" }}>
          {error}
        </p>
      )}
      {loading && <p>불러오는 중...</p>}
      {!loading && inquiries?.length === 0 && <p>조건에 맞는 문의가 없습니다.</p>}

      {!loading && inquiries && inquiries.length > 0 && (
        <>
          <div style={{ overflowX: "auto" }}>
            <Table>
              <thead>
                <tr>
                  <th>접수일</th>
                  <th>종류</th>
                  <th>회사 / 담당자</th>
                  <th>문의 내용</th>
                  <th>처리 상태</th>
                </tr>
              </thead>
              <tbody>
                {inquiries.map((inq) => (
                  <tr key={inq.publicId}>
                    <td style={{ whiteSpace: "nowrap" }}>{new Date(inq.createdAt).toLocaleString("ko-KR")}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <Tag variant="neutral">{BUSINESS_INQUIRY_TYPE_LABEL[inq.type]}</Tag>
                    </td>
                    <td style={{ minWidth: 180, wordBreak: "break-word" }}>
                      <div className="font-semibold">{inq.companyName}</div>
                      <div className="text-sm">{inq.contactName}</div>
                      <div className="text-sm">{inq.phone}</div>
                      <div className="text-sm">{inq.email}</div>
                    </td>
                    <td style={{ maxWidth: 420, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                      {inq.content}
                      <div className="text-xs text-gray-600 mt-2">접수 번호 {inq.publicId}</div>
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <select
                        className={SELECT_CLASS}
                        aria-label={`${inq.companyName} 처리 상태`}
                        value={inq.status}
                        disabled={busyId !== null}
                        onChange={(e) => changeStatus(inq, e.target.value as BusinessInquiryStatus)}
                      >
                        {BUSINESS_INQUIRY_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {BUSINESS_INQUIRY_STATUS_LABEL[s]}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>

          <div className="flex items-center justify-center gap-3 mt-4">
            <Button
              type="button"
              variant="secondary"
              disabled={page <= 0}
              onClick={() => {
                startLoading();
                setPage(page - 1);
              }}
            >
              이전
            </Button>
            <span className="text-sm">
              {page + 1} / {totalPages}
            </span>
            <Button
              type="button"
              variant="secondary"
              disabled={page + 1 >= totalPages}
              onClick={() => {
                startLoading();
                setPage(page + 1);
              }}
            >
              다음
            </Button>
          </div>
        </>
      )}
    </main>
  );
}
