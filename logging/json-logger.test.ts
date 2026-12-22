// @vitest-environment node
import { spawn, type ChildProcess } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isInternalOrigin, redact } from "./json-logger.cjs";

// 운영과 같은 방식(`node --require ./logging/register.cjs`)으로 서버를 띄워 표준 출력을 그대로 검사한다.
const SERVER = `
const http = require("node:http");
const secretBody = { email: "body@example.com", phone: "010-1234-5678", memo: "본문비밀" };
console.log("   ▲ Next.js");
console.log("");
process.emitWarning("낡은 API");
const server = http.createServer(async (req, res) => {
  if (req.url.startsWith("/log")) {
    await new Promise((r) => setTimeout(r, 30));
    console.error("[Home/getBanners] 실패 { error: ", new Error("GET http://api/x?keyword=비밀검색어 실패", { cause: new Error("연결 거부") }), " }");
    console.warn("본문", secretBody, [secretBody]);
    console.info(\`cookie: \${req.headers.cookie}\`);
    console.info(\`auth \${req.headers.authorization} by=\${"staff@example.com"} tel=01098765432\`);
  }
  if (req.url.startsWith("/fail")) res.statusCode = 500;
  if (req.url.startsWith("/hang")) return;
  req.url = "/rewritten";
  res.end("ok");
});
server.listen(0, "127.0.0.1", () => console.log("port=" + server.address().port));
`;

type Entry = Record<string, string>;
const JWT = "eyJhbGciOiJSUzI1NiJ9.eyJlbWFpbCI6ImEifQ.c2lnbmF0dXJl";
const TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";
const SPAN_ID = "00f067aa0ba902b7";

let child: ChildProcess;
let output = "";
let stderr = "";
let port = 0;

const entries = (): Entry[] =>
  output
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Entry);

async function waitFor(predicate: (e: Entry) => boolean): Promise<Entry> {
  for (let i = 0; i < 200; i++) {
    const found = output.endsWith("\n") ? entries().find(predicate) : undefined;
    if (found) return found;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`로그를 찾지 못했다:\n${output}\n${stderr}`);
}

const get = (url: string, headers: Record<string, string> = {}) =>
  fetch(`http://127.0.0.1:${port}${url}`, { headers }).then((r) => r.text());

const accessLog = (urlPath: string) => waitFor((e) => e.message.startsWith(`HTTP GET ${urlPath} `));

beforeAll(async () => {
  child = spawn(process.execPath, ["--require", path.resolve(__dirname, "register.cjs"), "-e", SERVER]);
  child.stdout?.on("data", (chunk) => (output += chunk));
  child.stderr?.on("data", (chunk) => (stderr += chunk));
  port = Number((await waitFor((e) => e.message.startsWith("port="))).message.slice(5));
}, 15_000);

afterAll(() => {
  child.kill();
});

describe("구조화 JSON 로그", () => {
  it("기동 로그와 Node 경고까지 전부 한 줄 JSON 이고 필수 필드가 있다", () => {
    const all = entries();
    expect(all.map((e) => e.message)).toEqual(expect.arrayContaining(["▲ Next.js", "Warning: 낡은 API"]));
    for (const e of all) {
      expect(new Date(e.timestamp).toISOString()).toBe(e.timestamp);
      expect(e.level).toMatch(/^(DEBUG|INFO|WARN|ERROR)$/);
      expect(e.service).toMatch(/^[a-z]+\.front$/);
      expect(e.message).not.toBe("");
    }
    expect(stderr).toBe("");
  });

  it("게이트웨이가 넘긴 요청 ID 와 trace ID 를 접근 로그와 처리 중 로그에 함께 남긴다", async () => {
    await get("/log/a?keyword=비밀검색어&email=q%40example.com", {
      "x-request-id": "req-A.1",
      traceparent: `00-${TRACE_ID}-${SPAN_ID}-01`,
      cookie: "ACCESS_TOKEN=cookie-secret; theme=dark",
      authorization: `Bearer ${JWT}`,
    });
    const access = await accessLog("/log/a");
    expect(access).toMatchObject({
      level: "INFO",
      logger_name: "http.access",
      requestId: "req-A.1",
      traceId: TRACE_ID,
      spanId: SPAN_ID,
    });
    expect(access.message).toMatch(/^HTTP GET \/log\/a status=200 durationMs=\d+$/);

    const related = entries().filter((e) => e.requestId === "req-A.1");
    expect(related).toHaveLength(5);
    const failure = related.find((e) => e.level === "ERROR");
    expect(failure?.stack_trace).toContain("Caused by: Error: 연결 거부");
  });

  it("같은 연결로 동시에 들어온 요청의 ID 가 섞이지 않는다", async () => {
    const ids = Array.from({ length: 20 }, (_, i) => `mix-${i}`);
    await Promise.all(ids.map((id) => get(`/log/${id}`, { "x-request-id": id })));
    for (const id of ids) {
      expect((await accessLog(`/log/${id}`)).requestId).toBe(id);
      expect(entries().filter((e) => e.requestId === id)).toHaveLength(5);
    }
  });

  it("요청 ID 가 없거나 형식에 어긋나면 새로 발급한다", async () => {
    await get("/none");
    await get("/bad", { "x-request-id": 'x" injected' });
    for (const p of ["/none", "/bad"]) {
      expect((await accessLog(p)).requestId).toMatch(/^[0-9a-f-]{36}$/);
    }
  });

  it("5xx 는 ERROR, 중간에 끊긴 요청은 aborted 로 남긴다", async () => {
    await get("/fail");
    expect((await accessLog("/fail")).level).toBe("ERROR");
    const request = http.get({ port, host: "127.0.0.1", path: "/hang" });
    request.on("error", () => undefined);
    setTimeout(() => request.destroy(), 100);
    expect((await accessLog("/hang")).message).toContain("aborted=true");
  });

  it("상태 확인과 정적 파일 요청은 남기지 않는다", async () => {
    await get("/health");
    await get("/probe", { "user-agent": "kube-probe/1.33" });
    await get("/_next/static/chunks/a.js");
    await get("/logo.svg");
    // 게이트웨이를 지난 요청은 UA 를 흉내 내도 남는다.
    await get("/spoofed", { "user-agent": "kube-probe/1.33", "x-request-id": "spoof-1" });
    await accessLog("/spoofed");
    expect(output).not.toMatch(/\/health|\/probe|_next\/static|logo\.svg/);
  });

  it("쿠키·토큰·이메일·전화번호·본문·쿼리 값이 출력 어디에도 없다", () => {
    expect(output).toContain("본문 {email, phone, memo} [Array(1)]");
    for (const secret of [
      "cookie-secret", "ACCESS_TOKEN", JWT, "eyJ", "staff@example.com", "body@example.com", "example.com",
      "01098765432", "010-1234-5678", "본문비밀", "비밀검색어", "keyword",
    ]) {
      expect(output).not.toContain(secret);
    }
  });
});

describe("redact", () => {
  it.each([
    ["GET /login?next=%2Fcart&code=abc 실패", "GET /login?[redacted] 실패"],
    ['{"access_token":"abc.def","x":1}', '{"access_token":[redacted],"x":1}'],
    ["password=hunter2 user=kim", "password=[redacted] user=kim"],
    ["Set-Cookie: SID=1; Path=/", "Set-Cookie: [redacted]"],
    ["kim%40example.co.kr", "[email]"],
    ["+82 10-1234-5678 / 010 1234 5678", "[phone] / [phone]"],
  ])("%s", (input, expected) => {
    expect(redact(input)).toBe(expected);
  });

  it("상품·주문 번호와 UUID 는 건드리지 않는다", () => {
    const text = "HTTP GET /products/20261222001 status=200 id=0b7ada77-0101-4234-8567-a59be1fcd2b6";
    expect(redact(text)).toBe(text);
  });
});

describe("isInternalOrigin", () => {
  it.each([
    ["http://product-api.customer.svc.cluster.local:8080", true],
    ["https://customer.posselect.com", true],
    ["https://evilposselect.com", false],
    ["https://posselect.com.evil.io", false],
    ["https://accounts.google.com", false],
  ])("%s → %s", (origin, expected) => {
    expect(isInternalOrigin(origin)).toBe(expected);
  });
});
