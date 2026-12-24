"use client";

import { useEffect, useState } from "react";
import {
  AdminPageHeader,
  AdminPanel,
  Button,
  Dialog,
  EmptyState,
  Field,
  Input,
  SkeletonBlock,
  Table,
  Tag,
  Toast,
} from "@posselect/ui";
import {
  BANNER_COLORS,
  EMPTY_BANNER_FORM,
  bannerState,
  formatPeriod,
  toBannerBody,
  toBannerForm,
  validateBannerForm,
  type AdminBanner,
  type BannerForm,
} from "@/lib/banners";

/** 편집 대상. 새 배너는 폼을 열 때 정한 키를 저장이 끝날 때까지 유지해, 다시 눌러도 하나만 만들어진다. */
type Editing = { mode: "create"; key: string } | { mode: "edit"; id: number };

type FetchState = {
  key: number;
  items: AdminBanner[];
  at: Date | null;
  error: string;
};

async function errorText(res: Response, fallback: string): Promise<string> {
  if (res.status === 403) return "권한이 없습니다. PRODUCT_MANAGER 또는 SYSTEM_ADMIN 역할이 필요합니다.";
  const text = (await res.text()).trim();
  // 서버의 거부 사유는 일반 텍스트다. JSON·HTML 은 사람이 읽을 문장이 아니므로 기본 문구로 바꾼다.
  return text && res.status < 500 && !/^[{<[]/.test(text) ? text : fallback;
}

// setState 를 부르지 않는 순수 조회 — 결과 반영은 호출부에서 한다(react-hooks/set-state-in-effect, gateway#286).
async function fetchBanners(): Promise<{ items: AdminBanner[]; at: Date } | { error: string }> {
  try {
    const res = await fetch("/api/admin/banners", { cache: "no-store" });
    if (!res.ok) return { error: await errorText(res, "배너 목록을 불러오지 못했습니다.") };
    return { items: await res.json(), at: new Date() };
  } catch {
    return { error: "배너 목록을 불러오지 못했습니다." };
  }
}

function EmptyBannerIcon() {
  return (
    <svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6" />
    </svg>
  );
}

function BannerEditor({
  form,
  title,
  busy,
  onChange,
  onSave,
  onCancel,
  onError,
}: {
  form: BannerForm;
  title: string;
  busy: boolean;
  onChange: (patch: Partial<BannerForm>) => void;
  onSave: () => void;
  onCancel: () => void;
  onError: (text: string) => void;
}) {
  const [uploading, setUploading] = useState(false);

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const data = new FormData();
      data.append("file", file);
      const res = await fetch("/api/admin/upload", { method: "POST", body: data });
      const result = await res.json().catch(() => ({}));
      if (res.ok) onChange({ imageUrl: result.imageUrl });
      else onError(result.error ?? "이미지를 올리지 못했습니다.");
    } catch {
      onError("이미지를 올리지 못했습니다.");
    } finally {
      setUploading(false);
      input.value = "";
    }
  };

  return (
    <AdminPanel title={title}>
      <div className="admin-stack" style={{ maxWidth: 560 }}>
        <Field label="제목">
          <Input value={form.title} maxLength={255} onChange={(e) => onChange({ title: e.target.value })} />
        </Field>
        <Field label="부제목 (선택)">
          <Input value={form.subtitle} maxLength={255} onChange={(e) => onChange({ subtitle: e.target.value })} />
        </Field>
        <Field label="연결 주소">
          <Input
            value={form.link}
            maxLength={500}
            placeholder="/ 또는 https://product.posselect.com/…"
            onChange={(e) => onChange({ link: e.target.value })}
          />
        </Field>
        <Field label="이미지 (선택) — JPG, PNG, WEBP, 5MB 이하">
          <input
            type="file"
            aria-label="이미지"
            accept="image/jpeg,image/png,image/webp"
            disabled={uploading || busy}
            onChange={upload}
          />
        </Field>
        {uploading && <p className="m-0 text-sm text-muted">이미지 올리는 중…</p>}
        {form.imageUrl && (
          <div className="admin-stack" style={{ alignItems: "flex-start", gap: 8 }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- 업로드 직후 확인용 미리보기 */}
            <img src={form.imageUrl} alt="배너 이미지 미리보기" style={{ maxHeight: 120 }} />
            <Button type="button" variant="secondary" disabled={busy} onClick={() => onChange({ imageUrl: "" })}>
              이미지 빼기
            </Button>
          </div>
        )}
        <Field label="배경색">
          <select
            className="input"
            aria-label="배경색"
            value={form.bgColor}
            onChange={(e) => onChange({ bgColor: e.target.value })}
          >
            {BANNER_COLORS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <div aria-label="배경색 미리보기" style={{ background: form.bgColor, color: "#fff", padding: 16 }}>
          <strong>{form.title || "제목"}</strong>
          <div>{form.subtitle}</div>
        </div>
        <Field label="정렬 순서 (작은 수가 먼저)">
          <Input inputMode="numeric" value={form.sortOrder} onChange={(e) => onChange({ sortOrder: e.target.value })} />
        </Field>
        <Field label="노출 시작 (한국 시간, 비우면 바로)">
          <Input type="datetime-local" value={form.startsAt} onChange={(e) => onChange({ startsAt: e.target.value })} />
        </Field>
        <Field label="노출 종료 (한국 시간, 비우면 계속)">
          <Input type="datetime-local" value={form.endsAt} onChange={(e) => onChange({ endsAt: e.target.value })} />
        </Field>
        <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={form.active} onChange={(e) => onChange({ active: e.target.checked })} />
          <span>사용</span>
        </label>
        <div className="admin-actions">
          <Button type="button" onClick={onSave} disabled={busy || uploading}>
            {busy ? "저장 중…" : "저장"}
          </Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
            취소
          </Button>
        </div>
      </div>
    </AdminPanel>
  );
}

/** 메인 페이지 배너 관리(gateway#415) — 추가·수정·노출 기간·정렬·사용 중지·삭제. */
export default function AdminBannersPage() {
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<FetchState | null>(null);
  const [actionError, setActionError] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [form, setForm] = useState<BannerForm>(EMPTY_BANNER_FORM);
  const [deleteTarget, setDeleteTarget] = useState<AdminBanner | null>(null);

  const loading = result?.key !== reloadKey;
  const banners = result?.key === reloadKey ? result.items : [];
  const loadedAt = result?.key === reloadKey ? result.at : null;
  const fetchError = result?.key === reloadKey ? result.error : "";

  const apply = (key: number, res: Awaited<ReturnType<typeof fetchBanners>>) => {
    if ("error" in res) {
      setResult({ key, items: [], at: null, error: res.error });
    } else {
      setResult({ key, items: res.items, at: res.at, error: "" });
    }
  };

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(""), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    let stale = false;
    fetchBanners().then((res) => {
      if (!stale) apply(reloadKey, res);
    });
    return () => {
      stale = true;
    };
  }, [reloadKey]);

  const reload = () => {
    setActionError("");
    setReloadKey((k) => k + 1);
  };

  const open = (target: Editing, values: BannerForm) => {
    setActionError("");
    setForm(values);
    setEditing(target);
  };

  /** 쓰기 요청을 보내고, 성공하면 목록을 다시 읽는다. 성공 여부를 돌려준다. */
  const send = async (url: string, init: RequestInit, done: string, fallback: string): Promise<boolean> => {
    setActionError("");
    setBusy(true);
    try {
      const res = await fetch(url, init);
      if (!res.ok) {
        setActionError(await errorText(res, fallback));
        return false;
      }
      setToastMessage(done);
      apply(reloadKey, await fetchBanners());
      return true;
    } catch {
      setActionError(fallback);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!editing) return;
    const problem = validateBannerForm(form);
    if (problem) return setActionError(problem);
    const body = JSON.stringify(toBannerBody(form));
    const json = { "Content-Type": "application/json" };
    const saved =
      editing.mode === "create"
        ? await send(
            "/api/admin/banners",
            { method: "POST", headers: { ...json, "Idempotency-Key": editing.key }, body },
            "배너를 추가했습니다.",
            "저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
          )
        : await send(
            `/api/admin/banners/${editing.id}`,
            { method: "PUT", headers: json, body },
            "배너를 저장했습니다.",
            "저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
          );
    if (saved) setEditing(null);
  };

  const confirmRemove = async () => {
    if (!deleteTarget || busy) return;
    const removed = await send(
      `/api/admin/banners/${deleteTarget.id}`,
      { method: "DELETE" },
      "배너를 삭제했습니다.",
      "삭제하지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
    );
    if (removed) {
      if (editing?.mode === "edit" && editing.id === deleteTarget.id) setEditing(null);
      setDeleteTarget(null);
    }
  };

  return (
    <div className="admin-stack">
      <AdminPageHeader
        title="배너 관리"
        description="메인 페이지 상단 배너입니다. 저장한 내용은 고객 화면에 최대 5분, 예약한 노출 시작·종료는 최대 15분 늦게 반영될 수 있습니다."
        actions={
          !loading && !fetchError && !editing ? (
            <Button
              type="button"
              onClick={() => open({ mode: "create", key: crypto.randomUUID() }, EMPTY_BANNER_FORM)}
            >
              배너 추가
            </Button>
          ) : undefined
        }
      />

      {actionError && (
        <p role="alert" className="m-0 text-sm" style={{ color: "var(--color-danger)" }}>
          {actionError}
        </p>
      )}

      {editing && (
        <BannerEditor
          form={form}
          title={editing.mode === "create" ? "배너 추가" : "배너 수정"}
          busy={busy}
          onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
          onSave={save}
          onCancel={() => setEditing(null)}
          onError={setActionError}
        />
      )}

      <AdminPanel flush>
        {loading && (
          <div className="admin-panel-body" role="status" aria-label="불러오는 중">
            <div className="admin-stack">
              <SkeletonBlock className="skeleton-line" />
              <SkeletonBlock className="skeleton-line" />
              <SkeletonBlock className="skeleton-line" />
            </div>
          </div>
        )}

        {!loading && fetchError && (
          <div className="admin-panel-body" role="alert">
            <div className="admin-stack" style={{ alignItems: "flex-start" }}>
              <p className="m-0" style={{ color: "var(--color-danger)" }}>
                {fetchError}
              </p>
              <Button type="button" variant="secondary" onClick={reload}>
                다시 시도
              </Button>
            </div>
          </div>
        )}

        {!loading && !fetchError && banners.length === 0 && (
          <div className="admin-panel-body">
            <EmptyState
              icon={<EmptyBannerIcon />}
              title="등록된 배너가 없습니다"
              action={
                <Button
                  type="button"
                  onClick={() => open({ mode: "create", key: crypto.randomUUID() }, EMPTY_BANNER_FORM)}
                >
                  배너 추가
                </Button>
              }
            />
          </div>
        )}

        {!loading && !fetchError && banners.length > 0 && loadedAt && (
          <>
            <Table className="admin-table">
              <thead>
                <tr>
                  <th className="num">순서</th>
                  <th>배너</th>
                  <th>연결 주소</th>
                  <th>노출 기간</th>
                  <th>상태</th>
                  <th>관리</th>
                </tr>
              </thead>
              <tbody>
                {banners.map((b) => {
                  const state = bannerState(b, loadedAt);
                  return (
                    <tr key={b.id}>
                      <td className="num">{b.sortOrder}</td>
                      <td style={{ background: b.bgColor, color: "#fff", whiteSpace: "normal", minWidth: 160 }}>
                        <strong>{b.title}</strong>
                        {b.subtitle && <div style={{ fontSize: 12 }}>{b.subtitle}</div>}
                      </td>
                      <td style={{ maxWidth: 220, whiteSpace: "normal", wordBreak: "break-all" }}>{b.link}</td>
                      <td>{formatPeriod(b)}</td>
                      <td>
                        <Tag variant={state.variant}>{state.label}</Tag>
                      </td>
                      <td>
                        <div style={{ display: "inline-flex", gap: 8 }}>
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => open({ mode: "edit", id: b.id }, toBannerForm(b))}
                          >
                            수정
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={busy}
                            style={{ color: "var(--color-danger)" }}
                            onClick={() => {
                              setActionError("");
                              setDeleteTarget(b);
                            }}
                          >
                            삭제
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <div className="admin-list-foot">
              <span className="text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
                총 {banners.length.toLocaleString("ko-KR")}건
              </span>
            </div>
          </>
        )}
      </AdminPanel>

      {deleteTarget && (
        <Dialog
          title="배너 삭제 확인"
          onClose={() => !busy && setDeleteTarget(null)}
          actions={
            <>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => setDeleteTarget(null)}>
                취소
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={confirmRemove}
                style={{ color: "var(--color-danger)", borderColor: "var(--color-danger)" }}
              >
                {busy ? "삭제 중…" : "삭제"}
              </Button>
            </>
          }
        >
          <p className="m-0">
            <strong>「{deleteTarget.title}」</strong> 배너를 삭제할까요?
          </p>
          <p className="mt-2 mb-0 text-sm text-muted">
            되돌릴 수 없습니다. 잠시 내리려면 「사용」을 끄세요.
          </p>
        </Dialog>
      )}

      {toastMessage && <Toast variant="success">{toastMessage}</Toast>}
    </div>
  );
}
