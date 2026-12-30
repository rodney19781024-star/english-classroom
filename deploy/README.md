# 在已有业务服务器上测试 LiveKit

配置面向有公网 IPv4 的 Linux 单机和已有 HTTPS 反向代理。默认配置仅部署 LiveKit。需要微信小程序音视频与按课次计量时，可叠加本页的服务配置。不要把 lab 下的模拟课堂和回环中继部署到公网。

1. 使用独立的测试密钥。在仓库外创建仅服务账号可读的 YAML 文件，格式为一行 `键名: 随机密钥`，权限设为 0600。密钥使用至少 32 字节的随机值。把绝对路径放入 CLASSROOM_KEY_FILE。业务 API 的 LIVEKIT_API_KEY 和 LIVEKIT_API_SECRET 与该文件保持一致。密钥不交给前端或写进日志。
2. 为 rtc 子域名配置 DNS 和受信任的证书。让原 HTTPS 网站按主机名把该子域名的 HTTPS 和 WebSocket 请求代理到 127.0.0.1:7880，保留 Upgrade、Connection 和 Host，禁记带查询参数的请求地址。无需启动第二个监听 443 的 HTTP 容器。业务 API 使用 LIVEKIT_URL=wss://rtc.example.com，替换为实际域名，并设置测试机构白名单。
3. 检查公网出口、云防火墙、本机端口占用和资源余量。测试模板使用 7881/TCP 和 7882/UDP 传输媒体，3478/UDP 提供内置 TURN，50000–50999/UDP 供中继分配。不要直接开放 7880。按实测的并发和中继候选峰值调整端口与带宽。
4. 在本目录执行 `docker compose config --quiet`，确认配置后执行 `docker compose up -d livekit`。核对服务状态、API 撤销能力检查、授权名单及师生实际入会。首次只测试一个班，不运行并发压测影响业务。
5. 以上配置提供 TURN/UDP。对 UDP 受限网络，需另行配置 TURN/TLS 后验收。为 turn 子域名配置 DNS 和证书，按 [官方部署说明](https://docs.livekit.io/transport/self-hosting/deployment/) 协调现有四层入口，将公网 TCP 443 按 SNI 区分网站和 TURN/TLS。普通 HTTP 路由不能代替 TURN/TLS。启用前复核证书、端口、受限网络的候选路径、双向媒体、断线恢复和令牌撤销。
6. 停测时先关闭该测试机构的新课堂入口并让当前课堂正常结束，再在本目录执行 `docker compose stop livekit`。不在此工程操作业务数据库。

## 受限网络可选 TURN/TLS

在需要 TCP 中继的测试环境使用 [compose.turn.yaml](compose.turn.yaml)。它替换同一目标路径的 LiveKit 配置，额外挂载证书链和私钥，保留已有密钥、信令地址、UDP 中继及可选的计量卷。默认部署保持不变。先核对 [LiveKit 部署文档](https://docs.livekit.io/transport/self-hosting/deployment/) 和 [v1.14.1 的 TLS 候选生成逻辑](https://github.com/livekit/livekit/blob/v1.14.1/pkg/service/roommanager.go#L1114-L1116)。本版本向客户端通告 TURN 域名的 TCP 443。

1. 将 [livekit.yaml](livekit.yaml) 复制到仓库外。给**现有** `turn` 节点添加下列五项，保留原 `enabled`、`udp_port`、绑定地址和端口范围。替换示例域名。不要创建第二个 `turn` 节点。

   ```yaml
     domain: turn.example.com
     tls_port: 5349
     external_tls: false
     cert_file: /run/secrets/turn-chain.pem
     key_file: /run/secrets/turn-key.pem
   ```

2. 设置三个绝对路径。`CLASSROOM_TURN_CONFIG_FILE` 指向完整配置，`CLASSROOM_TURN_CERT_FILE` 指向与 TURN 域名匹配的 PEM 完整证书链，`CLASSROOM_TURN_KEY_FILE` 指向私钥。限制文件权限，确认服务账号可读。不把文件放入项目或镜像。
3. 让已有四层入口将 TURN 域名的 TCP 443 透传到本机 5349，TLS 在 LiveKit 终止。只允许受信的四层入口访问该监听端口。原网站和 WSS 的 SNI 继续走其原地址，避免争用 443。如果四层代理会改写来源地址，应按[该版本配置示例](https://github.com/livekit/livekit/blob/v1.14.1/config-sample.yaml#L381-L400)核对地址保留或两端的 PROXY 协议设置。不要直接用下方配置接收已解密的流量。
4. 只验证配置时执行 `docker compose -f compose.yaml -f compose.turn.yaml config --quiet`。同时使用小程序和计量时执行 `docker compose -f compose.yaml -f compose.services.yaml -f compose.turn.yaml config --quiet`。启停时使用与验证相同的文件组合和顺序。已在课时不要重启服务。
5. 切换前后分别核验站点 HTTPS、WSS、证书链、受限网络实际选用的中继、双向媒体、重新连接与结束撤权。配置合并、TLS 握手或 STUN 成功均不能单独证明师生能通话。恢复时，在无在课人员后使用原文件组合重建 LiveKit，恢复原网关路由，保留计量卷。

## 增加小程序和媒体计量

这一组合用于具备 HTTPS 入口的 Linux 测试主机。先给业务 API 部署匹配的数据库迁移与接口，在白名单中仅放入获准的测试机构。建议先完成浏览器通话测试，再安排无在课人员的维护时间切换媒体镜像。使用同一主机时，监测 CPU、内存、带宽和业务响应时间，预留随时停止测试的余量。

在仓库外分别准备三个文件，限制为部署账号可读，避免在命令行或部署日志中输出实际配置。普通 Compose 配置只需要第一个文件。

| 环境变量 | 文件 |
| --- | --- |
| `CLASSROOM_KEY_FILE` | 上面的 LiveKit 密钥 YAML |
| `CLASSROOM_NATIVE_ENV` | [小程序网关](../native/README.md) 的环境变量文件 |
| `CLASSROOM_METER_ENV` | [媒体采集](../meter/README.md) 的环境变量文件 |

设置这三个**绝对路径**后，在本目录验证和构建。构建阶段需要拉取固定版本的基础镜像和依赖。下列命令不会启动课堂。

```sh
docker compose -f compose.yaml -f compose.services.yaml config --quiet
docker compose -f compose.yaml -f compose.services.yaml build livekit native
```

先通过反向代理把同域名下的精确路径 `/native` 路由到 `127.0.0.1:7898/native`，保留 WebSocket 升级头并关闭请求体、查询参数和消息内容记录。其余 LiveKit 信令仍走 7880。在微信后台为小程序配置业务请求域名和合法的 WSS 域名。在业务 API 端设置 `CLASSROOM_NATIVE_WS_URL` 和 `CLASSROOM_METER_KEYS`。媒体采样地址仅需网关主机能到达。检查两侧时钟同步。

经批准后执行 `docker compose -f compose.yaml -f compose.services.yaml up -d --no-build livekit native`。确认 SaaS 能看到节点心跳，随后用测试机构核对候课、媒体双向、旁听、教师移出及单课上行和下行采样。节点未出现、积压或有丢批时检查网络、采样权限、时间与卷可写性。未采到流量的课次保留未知。

停止时先限制新入课并结束在课人员，等采样队列排空，再执行 `docker compose -f compose.yaml -f compose.services.yaml stop native livekit`。保留具名计量卷及对应的节点标识。需要回到基础模式时撤下小程序入口和路由，清除业务 API 的小程序地址，再按首节启动基础服务。禁止将测试证书、身份、令牌或模拟账单放到公共仓库。
