#!/usr/bin/env node
import { parseArgs } from "node:util";

import { requestCoverage, saveCoverage } from "../src/collector.mjs";

try {
  const { values } = parseArgs({
    options: {
      platform: { type: "string" },
      device: { type: "string" },
      app: { type: "string" },
      output: { type: "string" },
      label: { type: "string" },
      timeout: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log(
      "用法：native-coverage --platform android|ios --device <序列号或 UDID> --app <应用 ID> [--output <目录，默认 .canyon_output>] [--label <采集点>] [--timeout <毫秒>]",
    );
  } else {
    const { platform, device, app, output = ".canyon_output", label } = values;
    if (!platform || !device || !app) throw new Error("需要 --platform、--device 和 --app");
    const timeout = values.timeout === undefined ? undefined : Number(values.timeout);
    const coverage = await requestCoverage({ platform, device, app, timeout });
    console.log(await saveCoverage(output, coverage, label));
  }
} catch (error) {
  console.error(`采集覆盖率失败：${error.message}`);
  process.exitCode = 1;
}
