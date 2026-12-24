#!/usr/bin/env bash
set -euo pipefail

ROOT=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
GUIDE_DIR="$ROOT/docs/user-guide"

node --input-type=module - "$GUIDE_DIR" <<'NODE'
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
const requiredMetaKeys = ["대상", "화면 주소", "최종 확인"];
const requiredSections = ["## 1.", "## 2.", "## 3.", "## 7."];
const forbiddenPatterns = [
  { label: "내부 IP(192.168.*)", regex: /192\.168\./ },
  { label: "클러스터 내부 IP(10.43.*)", regex: /10\.43\./ },
  { label: "테스트 계정 비밀번호(admin123)", regex: /admin123/ },
  { label: "GitHub 토큰(ghp_)", regex: /ghp_[A-Za-z0-9]{20,}/ },
  { label: "OpenAI 키(sk-)", regex: /\bsk-[A-Za-z0-9]{20,}/ },
  { label: "AWS 액세스 키(AKIA)", regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: "개인키 블록", regex: /BEGIN [A-Z ]*PRIVATE KEY/ },
];

if (!fs.existsSync(dir)) {
  console.error(`디렉터리가 없습니다: ${dir}`);
  process.exit(1);
}

const files = fs.readdirSync(dir).filter((name) => name.endsWith(".md")).sort();
const errors = [];

for (const fileName of files) {
  const content = fs.readFileSync(path.join(dir, fileName), "utf8");
  const lines = content.split(/\r?\n/);

  const h1 = lines.find((line) => line.startsWith("# "));
  if (!h1 || h1.slice(2).trim().length === 0) {
    errors.push(`${fileName}: H1 제목(# ...)이 없습니다.`);
  }

  for (const key of requiredMetaKeys) {
    const row = lines.find((line) => line.startsWith(`| ${key} |`));
    if (!row) {
      errors.push(`${fileName}: 메타데이터 표에 "${key}" 행이 없습니다.`);
      continue;
    }
    if (key === "최종 확인" && !/\d{4}-\d{2}-\d{2}/.test(row) && !row.includes("(미확인)")) {
      errors.push(`${fileName}: "최종 확인" 행에 YYYY-MM-DD 날짜 또는 "(미확인)" 표기가 없습니다.`);
    }
  }

  for (const section of requiredSections) {
    if (!lines.some((line) => line.startsWith(section))) {
      errors.push(`${fileName}: 필수 절 "${section}"이 없습니다.`);
    }
  }

  for (const { label, regex } of forbiddenPatterns) {
    if (regex.test(content)) {
      errors.push(`${fileName}: 공개 저장소 금지 패턴 검출 (${label}).`);
    }
  }
}

if (errors.length > 0) {
  console.error(`사용자 설명서 검증 실패 (${errors.length}건):`);
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(`사용자 설명서 검증 통과: ${files.length}건 (${dir})`);
NODE
