import { describe, expect, it } from "vitest";
import { getStaffGuideBySlug, getStaffGuides, parseStaffGuideMarkdown } from "./guides";

const SAMPLE_MD = `# 직원 테스트 설명서

| 항목 | 내용 |
|---|---|
| 대상 | 주문 담당 직원 |
| 화면 주소 | <https://admin.posselect.com/admin/sample> |
| 필요한 권한 | 관리자 계정 + ORDER_MANAGER |
| 최종 확인 | (미확인) |
| 관련 이슈 | lee-dohyun/admin.front#1 |

## 1. 이 기능으로 할 수 있는 일
직원용 기능 설명입니다.

## 2. 시작하기 전에
- 준비 없음

## 3. 따라 하기
1. 메뉴를 연다.

## 7. 알아 둘 제한 사항
- 제한 사항 없음
`;

describe("parseStaffGuideMarkdown", () => {
  it("파일명에서 슬러그를 만들고 제목·메타데이터·요약을 분리한다", () => {
    const parsed = parseStaffGuideMarkdown("sample-task.md", SAMPLE_MD);
    expect(parsed.slug).toBe("sample-task");
    expect(parsed.title).toBe("직원 테스트 설명서");
    expect(parsed.target).toBe("주문 담당 직원");
    expect(parsed.screenUrl).toBe("https://admin.posselect.com/admin/sample");
    expect(parsed.permission).toBe("관리자 계정 + ORDER_MANAGER");
    expect(parsed.lastVerified).toBe("(미확인)");
    expect(parsed.summary).toBe("직원용 기능 설명입니다.");
    expect(parsed.bodyMarkdown.startsWith("## 1. 이 기능으로 할 수 있는 일")).toBe(true);
  });
});

describe("getStaffGuides", () => {
  it("admin.front 의 실제 직원용 설명서 12건을 읽어온다", () => {
    const guides = getStaffGuides();
    expect(guides).toHaveLength(12);
    expect(getStaffGuideBySlug("product-review")?.title).toContain("검수");
    expect(getStaffGuideBySlug("product-qna-and-reviews")?.title).toContain("Q&A");
    expect(getStaffGuideBySlug("does-not-exist")).toBeNull();
  });
});
