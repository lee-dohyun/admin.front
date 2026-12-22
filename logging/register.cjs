"use strict";
/* eslint-disable @typescript-eslint/no-require-imports -- `node --require` 로 올리는 CommonJS 파일이다 */
// Dockerfile 의 `node --require` 로 Next 서버보다 먼저 실행된다(posselect-shell#20).
require("./json-logger.cjs").install({ service: "admin.front" });
