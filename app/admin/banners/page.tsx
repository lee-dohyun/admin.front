"use client";

import { useEffect, useState } from "react";
import { Button, Field, Input, Table, Tag } from "@posselect/ui";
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

type Message = { kind: "ok" | "error"; text: string };
/** 편집 대상. 새 배너는 폼을 열 때 정한 키를 저장이 끝날 때까지 유지해, 다시 눌러도 하나만 만들어진다. */
type Editing = { mode: "create"; key: string } | { mode: "edit"; id: number };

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
    <section style={{ marginTop: 24, display: "flex", flexDirection: "column", gap: 12, maxWidth: 560 }}>
      <h2 style={{ fontSize: 18, fontWeight: 700 }}>{title}</h2>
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
        <input type="file" aria-label="이미지" accept="image/jpeg,image/png,image/webp" disabled={uploading || busy} onChange={upload} />
      </Field>
      {uploading && <p>이미지 올리는 중…</p>}
      {form.imageUrl && (
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element -- 업로드 직후 확인용 미리보기 */}
          <img src={form.imageUrl} alt="배너 이미지 미리보기" style={{ maxHeight: 120 }} />
          <Button type="button" variant="secondary" disabled={busy} onClick={() => onChange({ imageUrl: "" })}>
            이미지 빼기
          </Button>
        </div>
      )}
      <Field label="배경색">
        <select className="input" aria-label="배경색" value={form.bgColor} onChange={(e) => onChange({ bgColor: e.target.value })}>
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
      <div style={{ display: "flex", gap: 8 }}>
        <Button type="button" onClick={onSave} disabled={busy || uploading}>
          {busy ? "저장 중…" : "저장"}
        </Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
          취소
        </Button>
      </div>
    </section>
  );
}

/** 메인 페이지 배너 관리(gateway#415) — 추가·수정·노출 기간·정렬·사용 중지·삭제. */
export default function AdminBannersPage() {
  const [banners, setBanners] = useState<AdminBanner[] | null>(null);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [form, setForm] = useState<BannerForm>(EMPTY_BANNER_FORM);

  const fail = (text: string) => setMessage({ kind: "error", text });

  const apply = (result: Awaited<ReturnType<typeof fetchBanners>>) => {
    if ("error" in result) return fail(result.error);
    setBanners(result.items);
    setLoadedAt(result.at);
  };

  useEffect(() => {
    let stale = false;
    fetchBanners().then((result) => {
      if (!stale) apply(result);
    });
    return () => {
      stale = true;
    };
  }, []);

  const open = (target: Editing, values: BannerForm) => {
    setMessage(null);
    setForm(values);
    setEditing(target);
  };

  /** 쓰기 요청을 보내고, 성공하면 목록을 다시 읽는다. 성공 여부를 돌려준다. */
  const send = async (url: string, init: RequestInit, done: string, fallback: string): Promise<boolean> => {
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(url, init);
      if (!res.ok) {
        fail(await errorText(res, fallback));
        return false;
      }
      setMessage({ kind: "ok", text: done });
      apply(await fetchBanners());
      return true;
    } catch {
      fail(fallback);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!editing) return;
    const problem = validateBannerForm(form);
    if (problem) return fail(problem);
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

  const remove = async (b: AdminBanner) => {
    if (!confirm(`「${b.title}」 배너를 삭제할까요? 되돌릴 수 없습니다. 잠시 내리려면 「사용」을 끄세요.`)) return;
    const removed = await send(
      `/api/admin/banners/${b.id}`,
      { method: "DELETE" },
      "배너를 삭제했습니다.",
      "삭제하지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
    );
    if (removed) setEditing(null);
  };

  return (
    <main className="max-w-6xl mx-auto p-6">
      <h1 className="text-2xl font-bold mb-2">배너 관리</h1>
      <p className="text-muted" style={{ marginBottom: 24, fontSize: 14 }}>
        메인 페이지 상단 배너입니다. 저장한 내용은 고객 화면에 최대 5분, 예약한 노출 시작·종료는 최대 15분 늦게
        반영될 수 있습니다.
      </p>

      {message && (
        <p
          role={message.kind === "error" ? "alert" : "status"}
          style={{ color: message.kind === "error" ? "var(--color-danger)" : "var(--color-success)", marginBottom: 16 }}
        >
          {message.text}
        </p>
      )}

      {!banners && !message && <p>불러오는 중…</p>}
      {banners?.length === 0 && <p>등록된 배너가 없습니다.</p>}

      {banners && banners.length > 0 && loadedAt && (
        <div style={{ overflowX: "auto" }}>
          <Table>
            <thead>
              <tr>
                <th>순서</th>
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
                    <td>{b.sortOrder}</td>
                    <td style={{ background: b.bgColor, color: "#fff" }}>
                      <strong>{b.title}</strong>
                      {b.subtitle && <div style={{ fontSize: 12 }}>{b.subtitle}</div>}
                    </td>
                    <td style={{ maxWidth: 220, wordBreak: "break-all" }}>{b.link}</td>
                    <td>{formatPeriod(b)}</td>
                    <td>
                      <Tag variant={state.variant}>{state.label}</Tag>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 8 }}>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => open({ mode: "edit", id: b.id }, toBannerForm(b))}
                        >
                          수정
                        </Button>
                        <Button type="button" variant="secondary" disabled={busy} onClick={() => remove(b)}>
                          삭제
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </div>
      )}

      {banners && !editing && (
        <div style={{ marginTop: 16 }}>
          <Button
            type="button"
            onClick={() => open({ mode: "create", key: crypto.randomUUID() }, EMPTY_BANNER_FORM)}
          >
            배너 추가
          </Button>
        </div>
      )}

      {editing && (
        <BannerEditor
          form={form}
          title={editing.mode === "create" ? "배너 추가" : "배너 수정"}
          busy={busy}
          onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
          onSave={save}
          onCancel={() => setEditing(null)}
          onError={fail}
        />
      )}
    </main>
  );
}
