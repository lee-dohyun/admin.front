"use strict";
/* eslint-disable @typescript-eslint/no-require-imports -- `node --require` 로 올리는 CommonJS 파일이다 */
/**
 * Next.js 서버용 구조화 JSON 로거(posselect-shell#20).
 *
 * `node --require ./logging/register.cjs server.js` 로 Next 보다 먼저 올라가서
 *   1) console.* 출력을 한 줄 JSON 으로 바꾸고(Next 자신의 기동·오류 로그 포함)
 *   2) HTTP 요청마다 접근 로그를 한 줄 남기고
 *   3) 서버에서 나가는 내부 fetch 에 X-Request-Id·traceparent 를 이어 붙인다.
 *
 * 필드 이름은 Spring 4곳(Boot logstash 형식)과 같다:
 * timestamp / level / service / message / logger_name / requestId / traceId / spanId / stack_trace.
 *
 * pino 를 쓰지 않은 이유: pino 는 앱 코드가 직접 부른 로그만 JSON 으로 만든다. Next 의 기동·렌더 오류
 * 로그와 요청 로그는 어차피 여기 있는 console 교체와 요청 구독이 필요하고, 그러면 pino 에 남는 일은
 * JSON.stringify 뿐이다.
 *
 * 요청 ID 를 fetch 호출부의 headers 로 넘기지 않는 이유: Next 의 데이터 캐시 키에 요청 헤더가 들어가서
 * 요청마다 캐시가 빗나가고, ISR 페이지에서 headers() 를 읽으면 동적 렌더링으로 바뀐다.
 * undici 진단 채널은 캐시 판단이 끝난 뒤 실제로 나가는 요청에만 붙는다.
 *
 * 이 파일은 프론트 5곳(store/customer/product/admin/partner.front)이 같은 내용을 쓴다. 저장소별로 다른
 * 값은 register.cjs 의 서비스 이름뿐이다. 고칠 때는 5곳을 함께 고칠 것.
 */
const { AsyncLocalStorage } = require("node:async_hooks");
const { randomUUID } = require("node:crypto");
const diagnosticsChannel = require("node:diagnostics_channel");
const { format, stripVTControlCharacters } = require("node:util");

const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/;
const TRACEPARENT = /^[0-9a-f]{2}-([0-9a-f]{32})-([0-9a-f]{16})-[0-9a-f]{2}$/;
// 게이트웨이 CorrelationIdFilter.isQuietStaticPath 와 같은 기준.
const QUIET_STATIC = /^\/_next\/static\/|\.(?:js|css|map|png|jpe?g|gif|webp|svg|ico|woff2?)$/i;
// containerd 는 16KB 를 넘는 줄을 쪼갠다. 쪼개지면 JSON 이 깨지므로 그 안에 들어오게 자른다.
const MAX_MESSAGE = 2000;
const MAX_STACK = 4000;

const context = new AsyncLocalStorage();

const REDACTIONS = [
  [/\beyJ[\w-]+(?:\.[\w-]+)*/g, "[token]"],
  [/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, "$1 [redacted]"],
  // cookie 는 값이 여러 개(a=1; b=2)라 줄 끝까지 지운다.
  [/\b((?:set-)?cookie)(["']?\s*[:=]\s*).*/gi, "$1$2[redacted]"],
  [
    /\b([\w-]{0,40}(?:token|password|passwd|secret|authorization|api[_-]?key))(["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}&]+)/gi,
    "$1$2[redacted]",
  ],
  [/\?[^\s"'`<>()?=]*=[^\s"'`<>()]*/g, "?[redacted]"],
  [/[\w.!#$&'*+/=?^`{|}~-]{1,64}(?:@|%40)[\w-]{1,63}(?:\.[\w-]{1,63})+/gi, "[email]"],
  [/(?<![\w-])(?:(?:\+|%2B)?82[-. ]?|0)1[016-9][-. ]?\d{3,4}[-. ]?\d{4}(?![\w-])/gi, "[phone]"],
];

/** 토큰·쿠키·이메일·전화번호·주소의 쿼리 값을 지운다. */
function redact(text) {
  return REDACTIONS.reduce((acc, [pattern, replacement]) => acc.replace(pattern, replacement), text);
}

function clean(text, max) {
  // 정규식에 넘기는 길이부터 제한한다 - 거대한 문자열이 이벤트 루프를 붙잡지 않게.
  const redacted = redact(stripVTControlCharacters(text.slice(0, max * 4))).trim();
  return redacted.length > max ? `${redacted.slice(0, max)}…[truncated]` : redacted;
}

/** 오류 객체에서 스택만 꺼낸다. 덧붙은 속성(요청 본문·응답 등)은 싣지 않고 digest·code·cause 만 본다. */
function errorStack(error, depth = 0) {
  const tags = ["code", "digest"]
    .filter((key) => typeof error[key] === "string" || typeof error[key] === "number")
    .map((key) => ` [${key}=${error[key]}]`)
    .join("");
  const own = `${error.stack || `${error.name}: ${error.message}`}${tags}`;
  return error.cause instanceof Error && depth < 3
    ? `${own}\nCaused by: ${errorStack(error.cause, depth + 1)}`
    : own;
}

// 다른 realm(Next 의 샌드박스)에서 만든 오류는 instanceof 로 못 잡는다.
function isError(value) {
  return value instanceof Error || Object.prototype.toString.call(value) === "[object Error]";
}

/** 객체는 요청 본문일 수 있으므로 값은 버리고 키 이름만 남긴다. */
function describe(arg) {
  if (isError(arg)) return `${arg.name}: ${arg.message}`;
  if (Array.isArray(arg)) return `[Array(${arg.length})]`;
  if (arg !== null && typeof arg === "object") return `{${Object.keys(arg).slice(0, 20).join(", ")}}`;
  return arg;
}

function write(service, level, loggerName, message, stack) {
  const ctx = context.getStore();
  const entry = {
    timestamp: new Date().toISOString(),
    message: clean(message, MAX_MESSAGE),
    logger_name: loggerName,
    level,
    service,
  };
  if (ctx) {
    entry.requestId = ctx.requestId;
    if (ctx.traceId) {
      entry.traceId = ctx.traceId;
      entry.spanId = ctx.spanId;
    }
  }
  if (stack) entry.stack_trace = clean(stack, MAX_STACK);
  if (!entry.message && !stack) return; // Next 가 여백으로 찍는 빈 줄
  process.stdout.write(`${JSON.stringify(entry)}\n`);
}

function patchConsole(service) {
  const levels = { log: "INFO", info: "INFO", warn: "WARN", error: "ERROR", debug: "DEBUG", trace: "DEBUG" };
  for (const [method, level] of Object.entries(levels)) {
    console[method] = (...args) => {
      const error = args.find(isError);
      write(service, level, "console", format(...args.map(describe)), error && errorStack(error));
    };
  }
  // Node 자신의 경고(폐기 예정 API 등)는 console 을 거치지 않고 stderr 로 바로 나간다.
  process.removeAllListeners("warning");
  process.on("warning", (warning) => {
    write(service, "WARN", "node.warning", `${warning.name}: ${warning.message}`);
  });
}

function contextOf(headers) {
  const incoming = headers["x-request-id"];
  const requestId = typeof incoming === "string" && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
  const traceparent = headers.traceparent;
  const trace = typeof traceparent === "string" ? TRACEPARENT.exec(traceparent) : null;
  return { requestId, traceparent: trace ? traceparent : undefined, traceId: trace?.[1], spanId: trace?.[2] };
}

/** kubelet 프로브. 게이트웨이를 지난 요청은 항상 X-Request-Id 가 있으므로 UA 를 흉내 내도 로그가 남는다. */
function isHealthCheck(request, path) {
  if (path === "/health") return true;
  return !request.headers["x-request-id"] && /^kube-probe\//.test(request.headers["user-agent"] || "");
}

function logRequests(service) {
  diagnosticsChannel.subscribe("http.server.request.start", ({ request, response }) => {
    const startedAt = process.hrtime.bigint();
    const ctx = contextOf(request.headers);
    // 이 채널은 'request' 이벤트 직전에 동기로 불린다 - 이후 처리 전체가 이 문맥에서 돈다.
    context.enterWith(ctx);
    // Next 는 처리 중에 request.url 을 바꾸므로(rewrite) 들어온 그대로를 먼저 떼어 둔다.
    const path = (request.url || "/").split("?", 1)[0];
    const method = request.method;
    if (isHealthCheck(request, path)) return;

    response.once("close", () => {
      const status = response.statusCode;
      const aborted = !response.writableFinished;
      if (status < 400 && QUIET_STATIC.test(path)) return;
      const durationMs = (process.hrtime.bigint() - startedAt) / 1000000n;
      let level = "INFO";
      if (status >= 500) level = "ERROR";
      else if (status >= 400) level = "WARN";
      const suffix = aborted ? " aborted=true" : "";
      context.run(ctx, () =>
        write(service, level, "http.access", `HTTP ${method} ${path} status=${status} durationMs=${durationMs}${suffix}`),
      );
    });
  });
}

/** 요청 ID 는 우리 서비스로 가는 호출에만 붙인다(클러스터 내부 DNS 와 posselect.com). */
function isInternalOrigin(origin) {
  try {
    return /(?:\.svc(?:\.cluster\.local)?|(?:^|\.)posselect\.com)$/.test(new URL(String(origin)).hostname);
  } catch {
    return false;
  }
}

function propagateToFetch() {
  diagnosticsChannel.subscribe("undici:request:create", ({ request }) => {
    const ctx = context.getStore();
    if (!ctx || !isInternalOrigin(request.origin)) return;
    request.addHeader("X-Request-Id", ctx.requestId);
    if (ctx.traceparent) request.addHeader("traceparent", ctx.traceparent);
  });
}

function install({ service }) {
  patchConsole(service);
  logRequests(service);
  propagateToFetch();
}

module.exports = { install, redact, isInternalOrigin };
