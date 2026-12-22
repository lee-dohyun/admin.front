/**
 * 공지사항·FAQ 관리(gateway#417) 순수 로직 — 네트워크·Next 에 의존하지 않는다(단위 테스트 대상).
 * 분류 값은 auth.api NoticeCategory / FaqCategory 와 같아야 한다(gateway Wiki Glossary §6-5).
 */
export type PostKind = "notices" | "faqs";

/** 화면이 다루는 공통 모양. 공지는 title/body/postedOn, FAQ 는 question/answer/sortOrder 를 쓴다. */
export interface Post {
  publicId: string;
  category: string;
  published: boolean;
  updatedAt: string;
  title?: string;
  body?: string;
  postedOn?: string;
  question?: string;
  answer?: string;
  sortOrder?: number;
}

export interface PostForm {
  category: string;
  heading: string;
  text: string;
  /** 공지는 게시일(YYYY-MM-DD), FAQ 는 표시 순서 */
  order: string;
  published: boolean;
}

export const POST_CONFIG = {
  notices: {
    name: "공지사항",
    pageTitle: "공지사항 관리",
    categories: { NOTICE: "공지", EVENT: "이벤트", MAINTENANCE: "점검" } as Record<string, string>,
    headingLabel: "제목",
    textLabel: "본문",
    textMax: 10000,
    orderLabel: "게시일",
    publicUrl: "https://www.posselect.com/notices",
  },
  faqs: {
    name: "FAQ",
    pageTitle: "FAQ 관리",
    categories: {
      DELIVERY: "배송",
      RETURN_EXCHANGE: "교환/반품",
      MEMBER: "회원",
      ORDER_PAYMENT: "주문/결제",
    } as Record<string, string>,
    headingLabel: "질문",
    textLabel: "답변",
    textMax: 5000,
    orderLabel: "표시 순서",
    publicUrl: "https://www.posselect.com/faq",
  },
} as const;

export const HEADING_MAX = 200;

/** 공지의 옛 번호(1~9) 또는 UUID. 그 밖의 값은 백엔드 경로에 끼워 넣지 않는다. */
export function isPostId(raw: string): boolean {
  return /^[0-9a-f-]{1,36}$/i.test(raw);
}

export function emptyForm(kind: PostKind, posts: Post[], now: Date): PostForm {
  const base = { category: Object.keys(POST_CONFIG[kind].categories)[0], heading: "", text: "", published: false };
  return kind === "notices"
    ? { ...base, order: now.toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }) }
    : { ...base, order: String(Math.max(0, ...posts.map((p) => p.sortOrder ?? 0)) + 10) };
}

export function toForm(kind: PostKind, post: Post): PostForm {
  return kind === "notices"
    ? { category: post.category, heading: post.title ?? "", text: post.body ?? "", order: post.postedOn ?? "", published: post.published }
    : { category: post.category, heading: post.question ?? "", text: post.answer ?? "", order: String(post.sortOrder ?? 0), published: post.published };
}

export function toBody(kind: PostKind, form: PostForm) {
  const { category, published } = form;
  const heading = form.heading.trim();
  const text = form.text.trim();
  return kind === "notices"
    ? { category, title: heading, body: text, postedOn: form.order, published }
    : { category, question: heading, answer: text, sortOrder: Number(form.order), published };
}

/** 문제가 있으면 안내 문구, 없으면 null. */
export function validateForm(kind: PostKind, form: PostForm): string | null {
  const config = POST_CONFIG[kind];
  if (!form.heading.trim()) return `${config.headingLabel}을 입력해 주세요.`;
  if (!form.text.trim()) return kind === "notices" ? "본문을 입력해 주세요." : "답변을 입력해 주세요.";
  if (kind === "notices" && !/^\d{4}-\d{2}-\d{2}$/.test(form.order)) return "게시일을 선택해 주세요.";
  if (kind === "faqs" && !/^\d{1,4}$/.test(form.order.trim())) return "표시 순서는 0~9999 사이의 숫자로 입력해 주세요.";
  return null;
}
