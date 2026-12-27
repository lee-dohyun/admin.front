"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AdminColumns,
  AdminPageHeader,
  AdminPanel,
  Button,
  Dialog,
  Field,
  Table,
  Tag,
  Textarea,
  Toast,
} from "@posselect/ui";
import { REVIEW_NOTE_MAX, STATUS_LABEL, canDecide } from "@/lib/submissions";
import { usePageTitle } from "@/lib/use-page-title";

type Issue = { id: number; code: string; field: string | null; message: string; severity: "BLOCKING" | "WARNING" };
type Detail = {
  submission: {
    id: number;
    productId: number;
    productName: string;
    sellerName: string | null;
    status: string;
    submittedBy: string | null;
    reviewedBy: string | null;
    reviewNote: string | null;
    createdAt: string;
    updatedAt: string;
    issues: Issue[];
  };
  product: {
    id: number;
    name: string;
    description: string | null;
    price: number;
    listPrice: number | null;
    stockQuantity: number;
    brand: string | null;
    freeShipping: boolean;
    status: string;
    sellerName: string | null;
    category: { id: number; name: string } | null;
    images: { id: number; imageUrl: string; sortOrder: number }[];
  } | null;
  attributes: { code: string; value: string | null }[];
  requirement: {
    requiredAttributes: { code: string; label: string; required: boolean }[];
    requiredDocuments: string[];
    restricted: boolean;
  } | null;
};

const won = (n: number | null | undefined) => (n == null ? "-" : `${Number(n).toLocaleString("ko-KR")}원`);

async function errorText(res: Response): Promise<string> {
  const text = await res.text();
  try {
    return JSON.parse(text).error ?? text;
  } catch {
    return text || `요청 실패 (${res.status})`;
  }
}

type Loaded = { data: Detail } | { error: string };

// setState 를 부르지 않는 순수 조회 — effect 에서 부르는 함수 안에 setState 가 있으면
// react-hooks/set-state-in-effect 에 걸린다(gateway#286). 결과 반영은 호출부의 .then 에서 한다.
async function fetchSubmission(id: number): Promise<Loaded> {
  const res = await fetch(`/api/admin/submissions/${id}`, { cache: "no-store" });
  if (!res.ok) return { error: res.status === 404 ? "제출을 찾을 수 없습니다." : "불러오지 못했습니다." };
  return { data: (await res.json()) as Detail };
}

export default function SubmissionReview({ id }: Readonly<{ id: number }>) {
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState("");
  const [approveOpen, setApproveOpen] = useState(false);
  const [busy, setBusy] = useState<"" | "approve" | "request-fix">("");
  const [actionError, setActionError] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const apply = useCallback((r: Loaded) => {
    if ("error" in r) setError(r.error);
    else setData(r.data);
  }, []);

  // 승인·보완 요청 뒤 다시 읽을 때 쓴다(이벤트 핸들러에서만 호출).
  const load = useCallback(async () => apply(await fetchSubmission(id)), [id, apply]);

  useEffect(() => {
    let stale = false;
    fetchSubmission(id).then((r) => {
      if (!stale) apply(r);
    });
    return () => {
      stale = true;
    };
  }, [id, apply]);

  usePageTitle(data ? `${data.submission.productName} 검수` : undefined);

  const executeDecision = async (decision: "approve" | "request-fix") => {
    setBusy(decision);
    setActionError("");
    try {
      const res = await fetch(`/api/admin/submissions/${id}/${decision}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reviewNote: note }),
      });
      if (!res.ok) throw new Error(await errorText(res));
      setNote("");
      setNoteError("");
      setApproveOpen(false);
      showToast(decision === "approve" ? "승인했습니다. 상품이 판매 중으로 바뀌었습니다." : "보완 요청을 보냈습니다.");
      await load();
    } catch (e) {
      setApproveOpen(false);
      setActionError((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const requestFix = () => {
    if (!note.trim()) {
      setNoteError("보완 요청 사유를 입력해 주세요. 파트너는 이 문장을 보고 수정합니다.");
      return;
    }
    setNoteError("");
    return executeDecision("request-fix");
  };

  if (error) {
    return (
      <div className="admin-stack">
        <div
          role="alert"
          className="text-sm p-3"
          style={{
            background: "var(--color-danger-bg)",
            color: "var(--color-danger)",
            border: "1px solid var(--color-danger)",
          }}
        >
          {error}
        </div>
      </div>
    );
  }
  if (!data) return <p className="text-sm text-muted">불러오는 중...</p>;

  const { submission: s, product: p, attributes, requirement } = data;
  const values = new Map(attributes.map((a) => [a.code, a.value ?? ""]));
  const blocking = s.issues.filter((i) => i.severity === "BLOCKING");
  const warnings = s.issues.filter((i) => i.severity === "WARNING");
  const decidable = canDecide(s.status);

  const reviewerText = s.reviewedBy ? ` · 심사 ${s.reviewedBy}` : "";
  const description = `판매자 ${s.sellerName ?? "-"} · 제출 ${s.submittedBy ?? "-"} · ${new Date(s.updatedAt).toLocaleString("ko-KR")}${reviewerText}`;

  return (
    <div className="admin-stack">
      <AdminPageHeader
        back={{ label: "검수 목록", href: "/admin/submissions" }}
        title={`제출 #${s.id} · ${s.productName}`}
        status={<Tag variant={STATUS_LABEL[s.status]?.variant ?? "neutral"}>{STATUS_LABEL[s.status]?.label ?? s.status}</Tag>}
        description={description}
        linkComponent={Link}
      />

      {actionError && (
        <div
          role="alert"
          className="text-sm p-3"
          style={{
            background: "var(--color-danger-bg)",
            color: "var(--color-danger)",
            border: "1px solid var(--color-danger)",
          }}
        >
          {actionError}
        </div>
      )}

      <AdminColumns
        side={
          <>
            {/* 자동 검사 결과 — WARNING 도 보여 준다: 통과는 됐지만 사람이 봐야 하는 것 */}
            <AdminPanel title="자동 검사 결과">
              <div className="admin-stack">
                {s.issues.length === 0 && <p className="text-sm">지적 사항 없음</p>}
                {[...blocking, ...warnings].map((i) => (
                  <p
                    key={i.id}
                    className="text-sm m-0"
                    style={{ color: i.severity === "BLOCKING" ? "var(--color-danger)" : "var(--color-warning)" }}
                  >
                    {i.severity === "BLOCKING" ? "차단" : "경고"} · {i.field ?? "공통"} · {i.message}
                  </p>
                ))}
              </div>
            </AdminPanel>

            <AdminPanel title="심사">
              <div className="admin-stack">
                {s.reviewNote && (
                  <p className="p-3 text-sm m-0" style={{ background: "var(--color-neutral-100)" }}>
                    심사 메모: {s.reviewNote}
                  </p>
                )}
                {decidable ? (
                  <>
                    <Field
                      label="사유 / 메모"
                      error={noteError}
                      helpText={`보완 요청은 사유 필수 — 파트너 화면에 그대로 표시됩니다. ${REVIEW_NOTE_MAX}자 이하.`}
                    >
                      <Textarea
                        rows={3}
                        maxLength={REVIEW_NOTE_MAX}
                        value={note}
                        onChange={(e) => {
                          setNote(e.target.value);
                          if (noteError) setNoteError("");
                        }}
                      />
                    </Field>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="primary"
                        disabled={busy !== "" || blocking.length > 0}
                        onClick={() => setApproveOpen(true)}
                      >
                        {busy === "approve" ? "승인 중..." : "승인"}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busy !== ""}
                        onClick={requestFix}
                      >
                        {busy === "request-fix" ? "요청 중..." : "보완 요청"}
                      </Button>
                    </div>
                    {blocking.length > 0 && (
                      <p className="text-sm m-0" style={{ color: "var(--color-danger)" }}>
                        차단 항목이 남아 있어 승인할 수 없습니다.
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-muted m-0">
                    이 제출은 지금 심사할 수 있는 상태가 아닙니다 (심사 대기일 때만 승인·보완 요청 가능).
                  </p>
                )}
              </div>
            </AdminPanel>
          </>
        }
      >
        {p && (
          <AdminPanel title="상품 정보">
            <div className="admin-stack">
              <div className="flex gap-2 flex-wrap">
                {[...p.images].sort((a, b) => a.sortOrder - b.sortOrder).map((img) => (
                  // eslint-disable-next-line @next/next/no-img-element -- CDN 이미지 미리보기
                  <img key={img.id} src={img.imageUrl} alt="" width={120} height={120} style={{ objectFit: "cover" }} />
                ))}
                {p.images.length === 0 && (
                  <p className="text-sm" style={{ color: "var(--color-danger)" }}>
                    이미지 없음
                  </p>
                )}
              </div>
              <Table className="admin-table">
                <tbody>
                  <tr><th>카테고리</th><td>{p.category?.name ?? "-"}</td></tr>
                  <tr><th>상품명</th><td>{p.name}</td></tr>
                  <tr><th>브랜드</th><td>{p.brand ?? "-"}</td></tr>
                  <tr><th>판매가 / 정가</th><td>{won(p.price)} / {won(p.listPrice)}</td></tr>
                  <tr><th>재고</th><td>{p.stockQuantity}</td></tr>
                  <tr><th>무료배송</th><td>{p.freeShipping ? "예" : "아니오"}</td></tr>
                  <tr><th>상품 상태</th><td>{p.status}</td></tr>
                </tbody>
              </Table>
              {p.description && <p className="text-sm m-0" style={{ whiteSpace: "pre-wrap" }}>{p.description}</p>}
            </div>
          </AdminPanel>
        )}

        <AdminPanel title="상품정보제공고시">
          <div className="admin-stack">
            {requirement?.restricted && (
              <p className="text-sm m-0">
                판매 권한이 필요한 카테고리입니다 (필요 서류: {requirement.requiredDocuments.join(", ") || "-"}).
              </p>
            )}
            {requirement && requirement.requiredAttributes.length > 0 ? (
              <Table className="admin-table">
                <tbody>
                  {requirement.requiredAttributes.map((a) => {
                    const v = values.get(a.code) ?? "";
                    return (
                      <tr key={a.code}>
                        <th>{a.label}{a.required && " *"}</th>
                        <td style={{ color: a.required && !v.trim() ? "var(--color-danger)" : undefined }}>
                          {v.trim() || "(비어 있음)"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            ) : (
              <p className="text-sm text-muted m-0">이 카테고리는 고시 입력 항목이 없습니다.</p>
            )}
          </div>
        </AdminPanel>
      </AdminColumns>

      {approveOpen && (
        <Dialog
          title="상품 승인"
          onClose={() => busy === "" && setApproveOpen(false)}
          actions={
            <>
              <Button type="button" onClick={() => setApproveOpen(false)} disabled={busy !== ""}>
                취소
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={busy !== ""}
                onClick={() => executeDecision("approve")}
              >
                {busy === "approve" ? "승인 중..." : "승인"}
              </Button>
            </>
          }
        >
          <p>
            「{s.productName}」을(를) 승인하면 즉시 쇼핑몰에 판매 상품으로 노출됩니다. 승인은 이
            화면에서 되돌릴 수 없습니다.
          </p>
        </Dialog>
      )}

      {toast && <Toast variant="success">{toast}</Toast>}
    </div>
  );
}
