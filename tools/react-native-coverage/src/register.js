import { Platform } from "react-native";

import { createRuntime } from "./runtime";

async function install() {
  const { default: native } = await import("./specs/NativeCanyonReactNativeCoverage");
  if (!native || !(await native.start())) return;

  const respond = createRuntime({
    native,
    getCoverage: () => globalThis.__coverage__,
  });
  let warned = false;
  setInterval(() => {
    void respond().catch((error) => {
      if (!warned) console.warn("Native 覆盖率响应失败", error);
      warned = true;
    });
  }, 200);
}

if (Platform.OS === "android" || Platform.OS === "ios") {
  void install().catch((error) => console.warn("Native 覆盖率接口启动失败", error));
}
