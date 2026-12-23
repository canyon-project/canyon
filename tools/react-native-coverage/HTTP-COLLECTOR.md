# HTTP 覆盖率采集方案

**状态：拟作为下一版默认方案，尚未实现。** 当前代码仍使用 Android 原生 socket 和 iOS Simulator loopback；本方案不改变现有接口的行为。

## 核心设计

**runner 决定什么时候取；App 负责读取内存并发送；collector 写完文件才告诉 runner 可以关 App。** 所有来自设备的 HTTP 请求都由 App 发起。App 不开端口，runner 不需要直连设备，也不需要为 Android 或 iOS 编写原生采集模块。

- **App 侧（RN JS）**：测试包在入口启动覆盖率 client。它用 React Native 的 `fetch` 等待取数指令；收到指令后，才读取并序列化当前 JS runtime 的 `globalThis.__coverage__`。Istanbul 插桩仍由接入项目在构建时开启。
- **runner 侧（Node.js）**：测试开始前由 npm 包启动一个小型 HTTP collector，整轮测试复用，结束后关闭。它只保存待处理请求和已完成结果，不需要数据库，也不负责合并、报表或上传 Canyon。
- **测试框架**：Midscene、Appium、Detox 或手工测试调用同一宿主接口。框架只决定采集点，不参与 HTTP 协议。

## 一次采集的顺序

1. runner 启动 collector，给每个测试设备或 App 实例分配独立会话。测试 App 拿到可访问的 collector 地址和短期凭证后，开始等待指令。
2. App 发 `GET /v1/commands`。这是**长轮询**：没有任务就保留连接一段时间，到期返回 `204`，App 随后重新发起 GET；不是高频轮询，也不会在空闲时序列化覆盖率。
3. runner 在关键操作后或 `afterEach` 的最前面调用 `snapshot({ sessionId, label })`。collector 用 GET 的响应下发 `{ requestId, type: "snapshot" }`。如果 App 尚未连接，指令在本轮会话内等待，直到请求超时或 App 取走。
4. App 收到指令后读取当时的 `__coverage__`，调用 `POST /v1/snapshots` 回传 `{ requestId, coverage }`。同一个 `requestId` 若遇到网络超时，重发之前序列化的快照，不重新读取计数。
5. collector 验证会话、请求和覆盖率对象，原子写入 runner 本地 `.canyon_output/coverage-*.json`。**写入成功后**才确认 POST 成功，并让 runner 的 `snapshot()` 返回文件路径；测试框架此时才能退出 App。同一个会话内重复提交同一 `requestId`，只返回原结果，不重复写文件。

首版同一会话串行采集。下发指令不等于完成：若 GET 响应丢失，collector 可在截止时间前重发同一 `requestId`；超时后不再受理这次请求的新快照。

每次成功采集只留一份**原始 Istanbul 对象**；文件里没有 HTTP 协议字段，不合并、不清零、不补零。没有覆盖率、App 未响应、连接失败或磁盘写入失败时，`snapshot()` 必须明确报错，不能用空 JSON 冒充成功。若同一进程多次采集，后一次仍是该时刻的累计计数。

## 拟提供的 npm 接口

| 入口 | 职责 |
| --- | --- |
| `@canyonjs/react-native-coverage/client` | 在覆盖率测试包中显式启动和停止 RN JS client；传入 collector 地址与会话凭证。 |
| `@canyonjs/react-native-coverage/collector` | 启动和关闭 Node HTTP collector，创建会话，提供 `snapshot()` 等待快照落盘。 |

首版只实现一种指令 `snapshot`，不做通用远程调用，不引入 WebSocket、原生 socket 备选或独立部署的后台服务。先在接入方现有的测试配置里提供地址和凭证，不为此另加自定义 Babel 插件或原生代码。

## 模拟器与真机怎么连

| 环境 | collector 地址 |
| --- | --- |
| Android 模拟器或 USB 真机 | 可用 `adb reverse` 转到 runner，或直接访问已可达的测试地址。 |
| iOS Simulator | 与 runner 同机时可用宿主 loopback。 |
| iOS 真机或云真机 | 使用设备能访问的 HTTPS 测试地址；必要时通过测试网关转发到 runner。手机的 `127.0.0.1` 不是 runner。 |

collector 默认只绑定本机。跨机器接入用 HTTPS 和短期、按会话授权的凭证；只有明确为真机配置了可达地址才开放网络访问。普通生产包不启用 client，也不放宽网络策略。局域网访问、证书或云设备转发需要按实际测试环境验证；**纯 JS 不代表真机无需配置网络**。

## 首版验收

- 从测试 runner 主动取两次，分别得到两份不同时间的原始 JSON；App 关闭前等到写盘确认。
- 重复 POST 同一请求不多写一份；超时、空覆盖率和写盘失败都有明确错误。
- 使用同一套 client 和 collector 分别跑通 Android 与 iPhone 真机；不用 Midscene 也能主动取数。
- 普通生产构建不会发 GET 或 POST。App 被强杀或 JS runtime 重启后，不承诺补回未采集的内存数据。
