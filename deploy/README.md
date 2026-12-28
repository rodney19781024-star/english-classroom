# 在已有业务服务器上测试 LiveKit

配置面向有公网 IPv4 的 Linux 单机和已有 HTTPS 反向代理。仅部署 LiveKit。不要把 lab 下的模拟课堂和回环中继部署到公网。

1. 使用独立的测试密钥。在仓库外创建仅服务账号可读的 YAML 文件，格式为一行 `键名: 随机密钥`，权限设为 0600。密钥使用至少 32 字节的随机值。把绝对路径放入 CLASSROOM_KEY_FILE。业务 API 的 LIVEKIT_API_KEY 和 LIVEKIT_API_SECRET 与该文件保持一致。密钥不交给前端或写进日志。
2. 为 rtc 子域名配置 DNS 和受信任的证书。让原 HTTPS 网站按主机名把该子域名的 HTTPS 和 WebSocket 请求代理到 127.0.0.1:7880，保留 Upgrade、Connection 和 Host，禁记带查询参数的请求地址。无需启动第二个监听 443 的 HTTP 容器。业务 API 使用 LIVEKIT_URL=wss://rtc.example.com，替换为实际域名，并设置测试机构白名单。
3. 检查公网出口、云防火墙、本机端口占用和资源余量。测试模板使用 7881/TCP 和 7882/UDP 传输媒体，3478/UDP 提供内置 TURN，50000–50999/UDP 供中继分配。不要直接开放 7880。按实测的并发和中继候选峰值调整端口与带宽。
4. 在本目录执行 `docker compose config --quiet`，确认配置后执行 `docker compose up -d livekit`。核对服务状态、API 撤销能力检查、授权名单及师生实际入会。首次只测试一个班，不运行并发压测影响业务。
5. 以上配置提供 TURN/UDP。对 UDP 受限网络，需另行配置 TURN/TLS 后验收。为 turn 子域名配置 DNS 和证书，按 [官方部署说明](https://docs.livekit.io/transport/self-hosting/deployment/) 协调现有四层入口，将公网 TCP 443 按 SNI 区分网站和 TURN/TLS。普通 HTTP 路由不能代替 TURN/TLS。启用前复核证书、端口、受限网络的候选路径、双向媒体、断线恢复和令牌撤销。
6. 停测时先关闭该测试机构的新课堂入口并让当前课堂正常结束，再在本目录执行 `docker compose stop livekit`。不在此工程操作业务数据库。
