# WebFlow Control

[English](README.md) · 简体中文 · [繁體中文](README.zh-TW.md)

面向 Firefox 和 LibreWolf 的本地代理管理扩展。v1.0.0 使用 Manifest V3、原生 JavaScript、HTML 和 CSS，运行时无第三方依赖。界面支持英文、简体中文和繁体中文，在配置页可选择跟随浏览器。主题支持跟随系统、浅色和深色。

## 临时安装

要求桌面版 Firefox 或 LibreWolf 140 及以上。Firefox ESR 140 可以加载扩展。LibreWolf 的隐私配置或管理员策略可能限制代理设置及隐私窗口授权。

1. 取得发行测试包 `dist/webflow-control-1.0.0.zip`，或按下方命令从源代码打包。
2. 在 **Firefox 或 LibreWolf** 的地址栏打开 `about:debugging#/runtime/this-firefox`。
3. 选择 **Load Temporary Add-on…**，选择 ZIP 文件。也可解压后选择其中的 `manifest.json`。
4. 从工具栏的扩展菜单打开 **WebFlow Control**。可将它固定到工具栏，再从弹出界面打开 **Open settings**。
5. 浏览器重启时会卸载临时安装。此 ZIP 用于调试加载，长期安装需要浏览器认可的签名包。

## 代理节点和模式

在设置页输入节点名称、协议、服务器和端口。服务器支持域名、IPv4 和 IPv6，端口范围为 1–65535。服务器字段只填主机地址，端口单独填写。新增首个节点会将它选为默认节点。单选按钮可以切换默认节点。处于 Global 时，删除当前节点前需要切换到其他模式或选中另一节点。

| 模式 | 行为 |
| --- | --- |
| **System** | 默认模式。释放本扩展自己的设置，使用浏览器已有的代理策略，包括手动代理、PAC、系统设置或其他扩展管理的设置。 |
| **Direct** | 使用 `browser.proxy.settings` 设置直接连接。需要在 `about:addons` 的扩展详情中允许隐私窗口访问，并取得浏览器的代理设置控制权。修改授权后可再次点击 **Direct**。 |
| **Global** | 要求选定节点并授权访问所有网站。使用 `browser.proxy.onRequest` 为 Firefox 允许扩展处理的请求选择代理。隐私窗口仅在获准时纳入范围。 |
| **Rule** | 按设置页中的规则自上而下查找首条启用且命中的规则。未命中时使用默认操作，初始为 SYSTEM。需要授权访问所有网站。 |

HTTP 节点通过明文连接到代理，HTTPS 节点通过 TLS 连接到代理。这两个选项描述客户端到代理服务器之间的传输协议，HTTP 和 HTTPS 目标站点都可使用这两类代理。SOCKS5 节点使用 Firefox 的 `socks` 类型，并将目标域名解析交给代理。Phase 1 节点表单提供地址和端口，代理认证管理超出本阶段范围。

弹窗分别显示所选模式和当前生效状态。浏览器策略、其他扩展控制、主机授权或隐私窗口访问权限可能限制能力。Global 和 Rule 在 Firefox 管理的代理设置被其他扩展占用或锁定时让出控制。对于选定代理的连接错误，Global 和 Rule 保留现有配置，代理链不追加浏览器原有代理或直接连接作为后备。重新选择当前模式可清除提示并重试。错误提示仅覆盖浏览器报告且可归因的错误，启用状态也不代表代理已通过健康检查。Firefox 不交给扩展处理的请求、受保护页面与未授权的隐私窗口遵循浏览器自身策略。

节点、规则、顺序、默认操作和模式保存在 `browser.storage.local`。会话错误提示仅保存错误类别，不保存 URL、请求头、错误原文或浏览历史。扩展没有遥测，也不主动向外部服务发送探测请求。全站访问权限在启用 Global 或 Rule 时由用户授予，可在扩展管理器撤回。

## 构建和检查

在仓库根目录运行。需要 Node.js 20+、npm 和 Python 3，无需安装项目依赖。

```sh
npm test
npm run build
unzip -t dist/webflow-control-1.0.0.zip
```

可使用 Mozilla 的 `web-ext` 进一步检查打包后的扩展。使用一个新的解压目录。

```sh
mkdir -p dist/lint-source-1.0.0
unzip -o dist/webflow-control-1.0.0.zip -d dist/lint-source-1.0.0
npx --yes web-ext@10.10.0 lint --source-dir dist/lint-source-1.0.0
```

## Firefox / LibreWolf 手动验收

在两个浏览器分别执行，建议使用独立测试配置文件和自己控制的代理服务。暂存浏览器原有代理设置以便对照。

| 检查项 | 步骤和预期 |
| --- | --- |
| 默认模式和原策略 | 安装前配置可工作的浏览器手动代理或 PAC。安装后弹窗默认显示 System，确认请求仍按原配置发送。 |
| 节点和持久化 | 添加 HTTP、HTTPS、SOCKS5 节点，编辑一个节点、切换默认节点并删除非活动节点。刷新设置页、关闭并重新打开弹窗，确认数据一致。试填空名称、带协议的地址、无效 IP 和端口 0 / 65536，确认提示错误。 |
| Global 和授权 | 先拒绝全站访问，确认弹窗仍显示浏览器策略生效。再次点击 Global 并授权。依次选中三种代理，通过代理端日志确认 HTTP 与 HTTPS 目标请求的实际路径。确认 HTTPS 代理使用 TLS，SOCKS5 代理收到需远程解析的主机名。 |
| 代理不可达 | 将活动节点改成不可达的地址或未监听端口。使用未缓存的测试 URL，确认请求失败且弹窗保留 Global 和当前节点。确认未转交给原代理。恢复节点并再次点击 Global 清除错误。 |
| Direct 和隐私权限 | 禁用隐私窗口访问，点击 Direct 并确认提示。授予权限后再次点击 Direct，确认原代理未收到测试请求。切换回 System，确认原策略和连通性恢复。 |
| 私密请求和控制冲突 | 分别在允许、拒绝隐私窗口访问的情况下对比 Global 的普通窗口和隐私窗口。用另一可信扩展接管浏览器代理设置，确认 WebFlow Control 显示冲突并让出控制。 |
| 外观和键盘 | 切换系统或浏览器浅色及深色主题，缩窄设置页。使用 Tab、方向键、空格和 Enter 操作弹窗、单选列表和表单，检查焦点与提示可见。 |

在 `about:debugging` 移除扩展后，浏览器应恢复自身的代理策略。

## 规则与测试器

在设置页的 **Rules** 区域添加、编辑、搜索、复制、删除或启停规则。列表顺序就是优先级，搜索只筛选显示结果。用 **Move up** 和 **Move down** 调整其完整列表中的位置。单独保存 **Default action** 作为未命中的操作。启用的 MATCH 也会匹配任意请求，可用作显式的最后一条规则。

| 匹配类型 | 匹配范围 |
| --- | --- |
| DOMAIN | 完整域名，支持大小写归一化、尾随点和国际化域名 |
| DOMAIN-SUFFIX | 域名本身及其子域名，按点分隔边界匹配 |
| DOMAIN-KEYWORD | 规范化域名中的关键词。非 ASCII 关键词先按 IDN 规则处理 |
| IP-CIDR / IP-CIDR6 | URL 中的字面 IPv4 / IPv6，可填单个地址或 CIDR 网段。匹配期间无需 DNS 查询 |
| MATCH | 任意可处理请求 |

**DIRECT** 在该请求上覆盖浏览器代理，**PROXY** 使用规则指定的节点，**REJECT** 取消请求，**SYSTEM** 保留该请求原有的浏览器代理决策。规则模式下，规则权限或代理控制不可用时，弹窗显示浏览器策略生效。用户授予隐私窗口访问权限后，规则覆盖 Firefox 允许扩展处理的隐私请求。

删除被引用的代理节点时，可将相关规则和默认操作重新绑定到其他节点，或停用相关规则。若默认也引用该节点，选择停用时会同时将默认操作恢复为 SYSTEM。无节点的停用 PROXY 规则需要重新绑定才能启用。

**Rule Tester** 接受域名、字面 IP 或完整 URL，并显示规范化主机、命中的规则和优先级、最终操作及代理节点。测试使用同一规则引擎，在本地运行，不发出网络请求。测试结果显示配置中的规则选择，实际浏览器请求还受权限、浏览器限制和其他扩展影响。

保留原扩展 ID。已有 v0.1.0、v0.2.0 和 v0.3.0 配置在 v1.0.0 首次读取时迁移至配置版本 4，保留节点、规则、顺序、默认操作和模式。v0.1.0 的空规则和 SYSTEM 默认操作会自动初始化。验证升级时请使用同一个测试配置文件，并通过 `about:debugging` 从原有解压目录重载升级后的扩展。

### Phase 2 手动验收补充

1. 保留浏览器的手动代理，首次启用 Rule 时拒绝全站授权，确认仍使用原策略。再次启用并授权后测试一条 DIRECT、一条 PROXY、一条 REJECT 与一条 SYSTEM。通过测试服务和代理端日志核对路径。使用 PAC 再重复 DIRECT 和 SYSTEM。
2. 为两条规则选择不同的代理节点，验证匹配请求分别到达对应的代理。停止其中一个代理，确认失败请求未回退，同时相邻规则仍可使用其他节点。重复测试 HTTP、HTTPS 和 SOCKS5。
3. 将重叠的两条规则调换顺序并停用首条，分别比较 Rule Tester 和新请求的结果。测试 IDN、后缀边界、IPv4 与 IPv6 CIDR、无命中和 MATCH。
4. 刷新设置页确认顺序和状态持久化。通过节点删除对话框分别测试重新绑定和停用，检查默认操作。用键盘测试搜索、编辑、排序和删除对话框。
5. 在扩展管理器撤回全站访问权限后验证实际策略和状态提示。在 LibreWolf 重复测试，并检查隐私窗口、冲突扩展以及亮暗主题。

### Phase 2 云端验收记录

- `npm test` 通过 16 项测试，包含 Phase 1 回归、配置迁移、规则顺序和引用、匹配、权限和冲突处理。
- `npm run build` 通过 14 个 JavaScript 文件的语法检查，完成 Manifest 与资源检查。ZIP 完整性检查通过。Mozilla `web-ext lint` 10.10.0 对打包后的扩展报告 0 错误、1 条 Firefox Android 版本警告。桌面最低版本保留为 140。
- Firefox ESR 153.9.0 在隔离配置中加载了安装包。通过回环服务验证了四种模式、Rule 中的两节点分流、HTTPS 代理 TLS 与 CONNECT、SOCKS5 远程 DNS、手动代理与 PAC 下的 DIRECT 和 SYSTEM、REJECT、代理拒绝连接后保留 Rule 且不回退、撤回全站权限后恢复浏览器策略，以及 Rule Tester 和两个页面的浅色与深色主题。
- 本地仍需完成 LibreWolf 实机、Firefox 140、原生授权对话框、隐私窗口、与另一代理扩展的实际控制冲突，以及完整键盘流程的验收。

## Phase 3 · Hosts 与 WebFlow Helper

扩展可独立使用原有四种模式和非 MAP 规则。使用 **MAP** 或 **Test Connection** 时，需在运行浏览器的同一台 Linux 机器安装 WebFlow Helper。

### Linux 安装、更新和卸载

Arch Linux 与常见 Linux 发行版均可从仓库构建。需要 Go 1.24+、Python 3 和常见 shell 工具。以下命令以 Linux x86-64 为例。

```sh
scripts/build-helper.sh
helper/native-messaging/install.sh install both dist/webflow-helper-linux-amd64
```

可用 `firefox` 或 `librewolf` 代替 `both`。已有受信任的预编译程序时，可直接将其路径传给安装脚本。ARM64 可用 `GOARCH=arm64 scripts/build-helper.sh` 生成对应程序。更新时将 `install` 改为 `update`，然后在扩展中停止 Helper 并重载扩展，再启动新的进程。卸载命令如下。

```sh
helper/native-messaging/install.sh uninstall both
```

二进制安装在 `~/.local/share/webflow-control`，Host 清单位于 Firefox 的 `~/.mozilla/native-messaging-hosts` 和 LibreWolf 的 `~/.librewolf/native-messaging-hosts`，只授权扩展 ID `webflow-control@evan-windproof`。采用特殊沙盒、安装渠道或不同系统配置目录的浏览器可能需要按其打包文档调整 Native Messaging 清单位置和可执行文件访问权限。

### 映射工作方式

1. 在 **Hosts** 添加映射。填写域名和 IPv4 或 IPv6 字面地址，必要时指定目标端口。端口留空时 HTTP 用 80，HTTPS 用 443。
2. 在 **Rules** 创建同域名的 DOMAIN → MAP 规则，选择映射并检查优先级。在弹窗切换至 Rule，并按需授予全站访问。
3. 在 **Diagnostics** 选择 **Start Helper** 并授予 Native Messaging 权限。Helper 启动并确认同步后，用 HTTP(S) 打开该域名。
4. 用 **Rule Tester** 查看最终路径。停用映射或停止 Helper 后，命中 MAP 的请求应被取消或显示代理错误。

Helper 监听随机 IPv4 回环端口，使用每次启动新生成的本地代理凭据，仅允许同步清单内的已启用域名。HTTP 保留原 Host。HTTPS 使用 CONNECT 隧道，浏览器继续验证原始域名证书。目标服务需要出示浏览器信任且涵盖原始域名的证书。Helper 不安装证书，也不解密 TLS。更改映射前先解绑引用它的规则；停用映射保留引用并阻断匹配请求。

### 连接测试、日志与备份

- **Test Connection** 通过 Helper 对明确输入的 HTTP(S) URL 发起一次请求。HTTP、HTTPS 和 SOCKS5 节点使用各自的协议，SOCKS5 由代理解析目标域名。测试不跟随重定向，输出连接结果、HTTP 状态、耗时和时间。Helper 使用系统信任库，而浏览器使用自身配置。二者的证书信任结果可能不同。
- **Network Logs** 默认关闭，开启后在浏览器会话存储保留最近 300 条可观测请求决策，不记录隐私窗口、完整 URL、查询串、请求头或内容。关闭收集会保留已有条目，随后可手动清空。完成和失败状态来自浏览器事件。某些请求只能看到决策。可按操作、代理节点和文本筛选并主动导出。
- **Configuration** 导出带版本的 JSON。导入先验证格式与引用，再预览。Merge 保留当前模式、默认操作和主题，去重并把新增规则追加到现有顺序末尾，同域名但目标不同的映射须手动处理。Replace 导入所选文件中的设置。Helper 凭据、启动偏好、日志和诊断不进入配置文件。
- **Diagnostics** 显示权限、控制状态、Helper 连接及同步、数量和错误类别。导出的报告不包含节点地址、域名、测试 URL 或凭据。

### Phase 3 验收补充

1. 在各浏览器临时加载 v0.3.0，并检查旧配置迁移。未安装或停止 Helper 时，非 MAP 规则仍应工作。
2. 在本地启用 HTTP 与 HTTPS 测试服务，分别添加 IPv4、IPv6 映射。通过浏览器地址栏、目标服务器日志和 Rule Tester 核对域名、Host、目标端口及 TLS SNI。受信任且域名匹配的证书应通过校验；不匹配或不受信任的证书应失败。
3. 在启用 MAP 的情况下停止 Helper、停用映射、断开目标服务并修改映射，检查状态和请求路径。验证未映射域名不会经 Helper 转发。
4. 分别通过 HTTP、HTTPS、SOCKS5 节点和 MAP 运行用户指定目标测试。验证成功、超时和目标不可达提示。
5. 验证日志默认关闭、启停、过滤、清空和导出，并检查隐私窗口不入日志。导出配置后分别预览 Merge、Replace 与损坏的 JSON，核对原有状态与引用。检查诊断导出及键盘导航。

Go 检查在 `helper/` 运行 `go test ./...` 和 `go vet ./...`。从仓库根目录运行 `scripts/build-helper.sh` 构建 Linux Helper。

### Phase 3 云端验收记录

- `npm test` 21 项通过。构建检查 21 个 JavaScript 文件及 Manifest、页面资源和导航锚点，ZIP 完整性通过。Mozilla `web-ext lint` 为 0 错误、1 条 Firefox Android 版本警告。桌面最低版本保持 140。
- Go 6 项测试通过，覆盖消息格式、授权和转发范围、并发 HTTP 与原 Host、IPv6、CONNECT 与证书校验、连接测试超时。通过 `go vet ./...` 和 Linux amd64 构建。
- Firefox ESR 153.9.0 通过临时配置与回环服务验证了 Native Messaging 映射同步、HTTP Host 保留、HTTPS CONNECT 与受信证书验证、Helper 停止后阻断 MAP、日志域名粒度，及 HTTP、HTTPS、SOCKS5、MAP 四类连接测试。回归覆盖四种模式、手动代理与 PAC、REJECT、权限撤回和深浅主题。
- LibreWolf、Firefox 140、各发行版的用户级 Host 安装路径、真实授权弹窗及完整键盘流程需本地验收。云端 Native Messaging 使用隔离的 Host 清单路径。

## v1.0.0 发布与验收

通过发行草稿中的 SHA256SUMS 校验 ZIP 和 Linux x86-64 / ARM64 安装包。解压对应架构的安装包后执行 `sh install.sh install both` 和 `sh install.sh check both`。使用 Firefox 或 LibreWolf 单独安装时，将 `both` 换成对应浏览器名。可通过 `scripts/release-artifacts.sh` 重新生成产物。

在配置中的 Language 下拉框切换语言并验证设置持久化。ZIP 用于临时加载；长期安装需要 Mozilla 签名的 XPI。详见[发行流程](release/RELEASE.md)、[安全审查](SECURITY.md)、[隐私说明](PRIVACY.md)和[验收报告](release/VALIDATION.md)。
