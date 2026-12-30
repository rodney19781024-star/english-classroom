# 微信小程序第一方媒体网关

学生从已登录的课表进入，经业务 API 取得短时课堂凭证。网关仅接受同一身份、同一课次的公开舞台与学生席位组合，另外核验与两者绑定的短期授权。每次续期仍由业务 API 核对课次和身份。学生开摄像头、私下发言、全班发言、小组口语各有独立动作。旁听和试听只接收公开内容。统一的同步课件、作答、白板和正式考勤继续走业务系统。

## 配置

使用 [部署说明](../deploy/README.md) 指定仓库外的独立环境变量文件，每行填写一个配置项。真实密钥由部署人员生成，不进入小程序包、页面或仓库。

| 变量 | 用途 |
| --- | --- |
| `LIVEKIT_URL` | 生产使用受信任的 `wss://rtc.example.com`，替换实际主机名，无凭证或查询参数 |
| `LIVEKIT_API_KEY` 与 `LIVEKIT_API_SECRET` | 与业务 API、该 LiveKit 实例的配置一致 |
| `CLASSROOM_NATIVE_PORT` | 默认 7898，仅监听 127.0.0.1 |
| `CLASSROOM_NATIVE_MAX_CLIENTS` | 默认 32，允许 1～512。包含检测和连接中的会话，按测试主机容量调整 |

业务 API 的 `CLASSROOM_NATIVE_WS_URL` 设置为第一方 `wss://rtc.example.com/native`。地址及课次凭证只由服务端决定。代理保留精确路径和协议升级头，WebSocket 连接不带查询字段。地址缺失时提示联系老师，不调用其他会议服务。

## 媒体与验收

当前按 16 kHz 单声道从 [Taro RecorderManager](https://docs.taro.zone/en/docs/3.x/apis/media/recorder/RecorderManager) 读取分片，解码后交给 LiveKit。返听使用 [LiveKit AudioStream](https://docs.livekit.io/reference/client-sdk-node/classes/AudioStream.html) 接收音轨，小程序播放 PCM。学生摄像头上传 120 × 160 或 160 × 120 的 I420 缩略帧，约每秒 5 帧，返回的教师画面按最大 320 × 240 缩放。课件逐页同步，缩略视频用于人物画面。音视频链路不提供录制或回放。

在本目录用 Node.js 24 执行 `npm ci --ignore-scripts --no-audit --no-fund` 和 `npm test`，覆盖角色、课次、来源、授权时限和发言范围。Docker 构建用 `gateway` 作为部署目标，`lab` 仅供本机模拟师生联调。运行镜像以 node 用户启动。务必在真实微信、手机与平板分别核对授权拒绝和再授权、来电及后台、方向切换、静音、听筒与扬声器、弱网和退出后的设备释放。
