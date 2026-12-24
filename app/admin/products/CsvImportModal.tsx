"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Papa from "papaparse";
import { Button, Dialog, Toast } from "@posselect/ui";

type CsvImportModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
};

type CsvRow = {
  categoryId?: string;
  name?: string;
  description?: string;
  price?: string;
  stockQuantity?: string;
  imageUrls?: string;
};

type ToastState = { variant: "success" | "warning" | "danger"; text: string };

export default function CsvImportModal({ isOpen, onClose, onSuccess }: Readonly<CsvImportModalProps>) {
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState({ total: 0, current: 0 });
  const [errors, setErrors] = useState<string[]>([]);
  const [resultMessage, setResultMessage] = useState<{ kind: "success" | "warning" | "danger"; text: string } | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((next: ToastState) => {
    setToast(next);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleClose = () => {
    if (isProcessing) return;
    setResultMessage(null);
    setErrors([]);
    onClose();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setFile(e.target.files[0]);
      setErrors([]);
      setResultMessage(null);
    }
  };

  const handleImport = () => {
    if (!file) return;

    setIsProcessing(true);
    setErrors([]);
    setResultMessage(null);

    Papa.parse<CsvRow>(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const rows = results.data;
        setProgress({ total: rows.length, current: 0 });

        let successCount = 0;
        const newErrors: string[] = [];

        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          try {
            if (!row.categoryId || !row.name || !row.price || !row.stockQuantity) {
              throw new Error("필수 필드(categoryId, name, price, stockQuantity) 누락");
            }

            const body = JSON.stringify({
              categoryId: Number(row.categoryId),
              name: row.name,
              description: row.description || null,
              price: Number(row.price),
              stockQuantity: Number(row.stockQuantity),
              imageUrls: row.imageUrls
                ? row.imageUrls.split(",").map((url) => url.trim()).filter(Boolean)
                : [],
            });

            const res = await fetch("/api/admin/products", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body,
            });

            if (!res.ok) {
              const err = await res.json().catch(() => ({}));
              throw new Error(err.message || "서버 에러");
            }

            successCount++;
          } catch (err: unknown) {
            const errorMessage = err instanceof Error ? err.message : String(err);
            newErrors.push(`[${i + 1}행] ${row.name || "이름없음"} - ${errorMessage}`);
          }

          setProgress((prev) => ({ ...prev, current: i + 1 }));
        }

        setIsProcessing(false);
        setErrors(newErrors);

        if (successCount > 0 && newErrors.length === 0) {
          const msg = `${successCount}개의 상품이 성공적으로 등록되었습니다.`;
          showToast({ variant: "success", text: msg });
          setFile(null);
          onSuccess();
          onClose();
        } else if (successCount > 0) {
          const msg = `${successCount}개의 상품이 등록되었고 ${newErrors.length}행에서 실패했습니다.`;
          setResultMessage({ kind: "warning", text: msg });
          showToast({ variant: "warning", text: msg });
          onSuccess(); // 일부 성공 시에도 목록 새로고침
        } else {
          setResultMessage({ kind: "danger", text: "상품 등록에 실패했습니다. 에러 내역을 확인해주세요." });
        }
      },
      error: (error) => {
        setErrors([`CSV 파싱 에러: ${error.message}`]);
        setResultMessage({ kind: "danger", text: "상품 등록에 실패했습니다. 에러 내역을 확인해주세요." });
        setIsProcessing(false);
      },
    });
  };

  return (
    <>
      {isOpen && (
        <Dialog
          title="CSV 대량 등록"
          maxWidth={560}
          onClose={isProcessing ? undefined : handleClose}
          actions={
            <>
              <Button type="button" variant="ghost" onClick={handleClose} disabled={isProcessing}>
                취소
              </Button>
              <Button type="button" variant="primary" onClick={handleImport} disabled={!file || isProcessing}>
                {isProcessing ? "처리 중..." : "등록 시작"}
              </Button>
            </>
          }
        >
          <div className="admin-stack">
            <div className="text-sm text-muted">
              <p>CSV 파일 첫 줄에는 다음 헤더가 포함되어야 합니다:</p>
              <code
                className="block mt-2 p-2 text-xs"
                style={{
                  background: "var(--color-surface)",
                  color: "var(--color-text)",
                  border: "1px solid var(--color-divider)",
                }}
              >
                categoryId, name, description, price, stockQuantity, imageUrls
              </code>
              <p className="mt-2">* imageUrls는 콤마(,)로 구분된 여러 URL을 입력할 수 있습니다.</p>
            </div>

            <div>
              <input
                type="file"
                accept=".csv"
                aria-label="CSV 파일 선택"
                onChange={handleFileChange}
                disabled={isProcessing}
                className="block w-full text-sm text-muted file:mr-4 file:py-2 file:px-4 file:border-0 file:text-sm file:font-semibold file:bg-[var(--color-accent)] file:text-[var(--color-panel)] hover:file:opacity-90"
              />
            </div>

            {isProcessing && (
              <div>
                <div className="text-sm mb-1" role="status">
                  진행 상태: {progress.current} / {progress.total}
                </div>
                <div className="w-full h-2.5" style={{ background: "var(--color-surface)" }}>
                  <div
                    className="h-2.5 transition-all duration-300"
                    style={{
                      background: "var(--color-accent)",
                      width: `${progress.total > 0 ? (progress.current / progress.total) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {resultMessage && (
              <div
                role={resultMessage.kind === "danger" ? "alert" : "status"}
                className="text-sm p-3"
                style={{
                  background: `var(--color-${resultMessage.kind}-bg)`,
                  color: `var(--color-${resultMessage.kind})`,
                  border: `1px solid var(--color-${resultMessage.kind})`,
                }}
              >
                {resultMessage.text}
              </div>
            )}

            {errors.length > 0 && (
              <div
                role="alert"
                className="max-h-32 overflow-y-auto p-3 text-sm"
                style={{
                  background: "var(--color-danger-bg)",
                  color: "var(--color-danger)",
                  border: "1px solid var(--color-danger)",
                }}
              >
                <ul className="list-disc pl-4">
                  {errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Dialog>
      )}

      {toast && <Toast variant={toast.variant}>{toast.text}</Toast>}
    </>
  );
}
