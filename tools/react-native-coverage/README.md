# @canyonjs/react-native-coverage

从 Android 和 iOS Simulator 上运行的 React Native App 读取 JavaScript 覆盖率。App 只按请求返回当前 JS runtime 的 Istanbul `globalThis.__coverage__`，由测试 runner 一次取数、保存一份原始 JSON。可与 Midscene、Appium、Detox、自研框架或手工测试一起使用，不依赖 Canyon 服务。

> 下一版拟改用 [HTTP collector 方案](./HTTP-COLLECTOR.md)：runner 主动请求，App 长轮询并 POST 回传，不再依赖原生采集模块。本文其余部分仍描述当前已实现的原生 socket 方案。

## 接入 App

要求 React Native **0.86.x 新架构**，使用标准 Android 和 iOS autolinking。独立 runner 需要 Node.js 20 以上，不需要安装 React Native；构建 App 时请遵循 React Native 自己的 Node.js 版本要求。

```sh
npm install @canyonjs/react-native-coverage
npm install -D babel-plugin-istanbul
```

在 React Native 的启动入口（通常是 `index.js`）加入：

```js
import "@canyonjs/react-native-coverage/register";
```

保留现有的 Babel preset 和插件，只在覆盖率构建时追加 Istanbul。例如，在现有配置里构建 `plugins` 数组时加入：

```js
const coveragePlugins =
  process.env.NATIVE_COVERAGE === "1"
    ? [
        [
          "istanbul",
          {
            include: ["src/**/*.{js,jsx,ts,tsx}"],
            exclude: ["**/*.d.ts", "**/*.test.*", "**/*.spec.*"],
          },
        ],
      ]
    : [];

// 将 ...coveragePlugins 合入现有 plugins；按项目调整业务源码范围。
```

**插桩和原生监听是两个开关。** 安装 npm 包或导入 `register` 不会自动插桩，也不会修改已安装的 App。以下命令用现有 Release 配置启用两个开关，无需另增构建变体或手写原生注册。

**Android**：在 `android/` 下构建，按需替换模块名或变体名。建议在独立 CI 工作目录运行：覆盖率构建与普通 Release 不应复用同一 APK 或 bundle 产物；如果在同一目录切换，请重新生成 bundle，避免把插桩产物当作生产包。

```sh
NATIVE_COVERAGE=1 ./gradlew :app:assembleRelease \
  -PcanyonReactNativeCoverage=1 --rerun-tasks --no-build-cache
```

**iOS Simulator**：安装依赖后运行 CocoaPods（如 `cd ios && bundle exec pod install`），再从项目根目录构建。替换 workspace 与 scheme，给覆盖率构建单独的 DerivedData。原生开关通过 `xcodebuild` 传给 Pod target，不需要改 App 的 Bundle ID。

```sh
NATIVE_COVERAGE=1 xcodebuild \
  -workspace ios/MyApp.xcworkspace -scheme MyApp -configuration Release \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath build/coverage-ios CODE_SIGNING_ALLOWED=NO \
  NATIVE_COVERAGE=1 CANYON_REACT_NATIVE_COVERAGE_ENABLED=1 build
```

未设置原生构建开关时，即使普通包链接了该模块，也不会启动监听。

## 从 runner 取数

安装并启动覆盖率测试包，执行已插桩的业务代码。采集必须发生在 App 关闭或 JS runtime 重启**之前**。可在关键步骤之后、`afterEach` 或 teardown 的最前面采集；同一 App 请串行取数。App 在后台暂停 JS 时可能无法响应。

```sh
npx --no-install native-coverage \
  --platform android --device emulator-5554 --app com.example.app \
  --label home-screen
```

CLI 默认把结果写到当前工作目录的 `.canyon_output/`，可用 `--output` 覆盖，`--timeout` 指定等待响应的毫秒数。Android 用 ADB 序列号及实际 `applicationId`（包含 flavor 后缀）；iOS 改为 `--platform ios`，使用 Simulator UDID 和安装包的 Bundle ID。

测试框架也可以调用类型化的 Node ESM API：

```js
import { requestCoverage, saveCoverage } from "@canyonjs/react-native-coverage/collector";

const coverage = await requestCoverage({
  platform: "android",
  device: "emulator-5554",
  app: "com.example.app",
});
const file = await saveCoverage(".canyon_output", coverage, "after-login");
console.log(file);
```

`requestCoverage` 只读数据，`saveCoverage` 在宿主机原子写入独立文件。JSON 就是 Istanbul 覆盖率对象，不包含传输头，不清零、不合并、不补零、不上传。只收集当前主 JS runtime 中已执行且插桩的业务文件，不包含原生代码、未加载模块或其他 JS runtime（例如 UI Worklets）。读取失败或结构不完整时会报错，不会写空文件。

## 传输与限制

- **Android**：用本机 `adb` 临时转发到设备上的抽象 Unix socket，设备端只接受 ADB 的 shell/root UID。真机还取决于设备的 ADB / SELinux 策略；不保证所有 OEM 真机可用。无需为组件增加网络权限。
- **iOS Simulator**：只监听宿主共享的 `127.0.0.1:18687`。每台宿主只启动一台目标模拟器、一个开启采集的 App；不是认证端点，同一宿主的其他进程也能访问。iOS 真机不支持。
- 两端返回含应用 ID 的响应，runner 检查它与请求目标一致，随后仅保存覆盖率对象。默认等待响应 12 秒，单次响应最大 32 MiB。采集接口只应在测试构建开启。

## 开发与发布

包内不提交 Codegen 产物，不需要先编译才能创建 npm tarball。应用构建时由 React Native 为其所用版本生成原生绑定。

- `pnpm --filter @canyonjs/react-native-coverage test`：运行 Node 层的快照与协议测试，不需要设备。
- 发布前应从实际 npm tarball 安装到独立的 RN 0.86 App，验证 Android 和 iOS 自动链接、原生构建和取数，并确认普通 Release 不开启监听。
