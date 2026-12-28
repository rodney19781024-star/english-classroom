# English Classroom · 在线教室

独立开发和验证 LiveKit 音视频组件、服务端媒体适配器及单机部署配置。师生从业务系统的课次进入，沿用原有登录、角色和机构权限。教学内容由老师选择后同步，正式开课、签到和考勤由业务系统分别确认。

## 从空目录构建

使用 Node.js 24、npm 和此仓库的 package-lock.json。无需业务仓库、数据库、云密钥或系统摄像头。

```sh
npm ci --ignore-scripts --no-fund --no-audit
npm test
```

`npm test` 先执行 `npm run build`，再顺序执行测试。发布物在 dist 中。两套包使用同一版本号，升级后一起验证。发布清单 release.json 包含各文件的 SHA-256，来自受信任提交的清单用来核对复制结果。仓库不包含依赖目录、临时数据、LiveKit 可执行文件或构建缓存。

| 目录 | 用途 |
| --- | --- |
| client | 浏览器端通话、设备、重连、举手与发言、教学展示、答题和白板 |
| server | LiveKit 授权、令牌撤销、发言控制和显示更新通知 |
| dist/classroom-rtc | 供教师端和学生 H5 使用的 ESM 包，含类型声明 |
| dist/classroom-media | 供业务 API 使用的 CommonJS 包，含类型声明 |
| dist/lab | 保持旧测试命令可用的本地工具，仅供开发机使用 |
| lab | 本机 LiveKit、双端练习和媒体负载测试 |
| deploy | Linux 单机共用业务服务器的 Compose 配置及网络说明 |

## 业务集成

业务仓库在自己的根目录执行下列命令。第一条仅在主动升级时运行，按实际位置传入已验证的发布目录。

```sh
node scripts/classroom-release.mjs --install english-classroom/dist
node scripts/classroom-release.mjs --check
```

业务侧保留发布清单与编译产物，正常安装、编译和部署不要求另行拉取课堂源码。若替换运行依赖，应同步更新业务端的 pnpm 锁文件。更新后重新构建 API、教师端和学生 H5，再跑业务端的隔离课次测试。

- 浏览器使用 `openClassroom({request, onTeacher, onClosed})`。request 由宿主应用绑定当前登录身份和课次。教师可通过 TeacherBridge 发送选定的内容、订阅变化和控制课堂面板。客户端不能指定可信身份。
- API 在完成机构、课次、名单和设备占用校验后调用 LessonMedia。只有服务端持有 LIVEKIT_API_KEY 与 LIVEKIT_API_SECRET。生产的 LIVEKIT_URL 必须使用 wss。凭据不得写入页面、日志、缓存文件或 Git。
- 学生的摄像头和普通发言只供授课端订阅。全班发言须经本人确认，单独授权麦克风。发言结束由业务系统收回授权。教学展示与答题以业务系统授权后的数据为准，禁止传递教师页面、名单、备注或未公开的答案。

## 本机音视频验收

在 Windows x64 安装 Chrome 和 Microsoft Zira Desktop 语音，用 PowerShell 执行以下命令。第一次准备会校验 LiveKit 1.14.1 的压缩包与可执行文件，并在本地生成五个练习单词的语音。

```powershell
./tools/prepare.ps1
npm run test:av
```

测试使用模拟摄像头和麦克风，经实际 LiveKit 服务双向播放，并验证发言、静音、题目和重入。需要 17900、17901、17910、17912、17913 及本机中继端口空闲。关闭手动体验后再运行。截图写入 outputs。单独运行 `npm start` 可在本机浏览器访问 http://127.0.0.1:17900/ 手动体验。手动启用设备会使用本机硬件，建议佩戴耳机。

可选小规模媒体检测使用 `npm run test:load -- 1 1 15`，参数为班数、每班学生数和秒数。本机结果不能代表公网容量。双端练习只使用内存中的课次，业务授权和正式考勤另由业务仓库的临时数据库验证。

## 部署

参见 [Linux 共享主机配置](deploy/README.md)。不要把本地体验程序、测试身份或回环中继暴露到公网。公网验收需另外核对 HTTPS、WSS、UDP、TURN/TLS 和真实师生设备。
