# PEL监控室 · 网页直播观赛台

本地网页原型：读取抖音、斗鱼、虎牙、快手公开房间中的临时 FLV 播放地址，浏览器直连平台 CDN。无需登录，不接收账号 Cookie；登录、弹幕与礼物通过每格“原站互动”前往平台页面完成。

## 启动

在此目录运行 `python3 server.py`，然后用本机 Chrome 打开 <http://127.0.0.1:8892>。可通过 `PORT=8893 python3 server.py` 更换端口。

依赖 Python 3 与 `curl`；斗鱼额外需要 Node.js 22.14+，辅助脚本使用 Node 权限模式。mpegts.js 已随项目附带，不需要前端安装或构建。默认只监听本机，本地地址不能直接分享给朋友。

修改 `server.py` 或 `resolve.py` 后需要重启预览服务。当前没有公网部署或生产服务配置。

## 操作

- 添加直播：完整长链接可识别四个平台，多个链接用空格或逗号分隔；纯数字默认按抖音处理。支持抖音 `www.douyin.com/follow/live/房间号?anchor_id=…` 关注页直播链接（按路径中的房间号识别），以及快手 `.com` / `.cn` 房间链接。
- 布局：默认三列，空间不足时减少列数；拖动每格右下角调整大小，尺寸保存在浏览器。没有网页端固定路数上限，实际受设备和网络限制。
- 播放：画面内悬浮栏提供播放/暂停、静音、清晰度、全屏和原站入口。鼠标移入显示，停留约两秒后隐藏；暂停或键盘聚焦时保留。触屏点画面唤起/收起；画面获得焦点后可按空格暂停/恢复。顶部刷新图标重新解析该房间。
- 调音：顶部“调音”面板调节每路音量、整体音量与总静音；重连、切画质及刷新后恢复声音偏好。浏览器仍可能要求点击播放以允许出声。
- 观看历史：右侧面板展示最近 30 个直播间，可追加、单条删除或清除。追加历史保留其他播放器；历史和主播名只保存在当前浏览器。
- 显隐：添加区域和全部标题栏每次打开/刷新默认显示；本页内可手动隐藏，新增房间沿用本次标题栏状态。

主播头像和昵称可打开原直播间；资料缺失时显示占位。示例房间可能下播，“载入示例”会替换现有窗口并访问真实公开页。组合参数 `?rooms=douyin:12345,huya:example` 可指定启动房间，目前没有生成分享链接的按钮；刷新普通页面后可从历史重开。

## 文件

| 文件 | 用途 |
| --- | --- |
| `index.html`、`app.js` | 页面、播放器生命周期、布局、调音和历史 |
| `stream-audio.js` | iPad 直播音频分片解码、音量增益和画面时钟同步 |
| `audio-file.js` | 将 AAC 分片重建为带完整索引和正确编码配置的音频 MP4 文件 |
| `styles.css`、`styles-override.css` | 基础样式及现有界面适配，按顺序加载 |
| `server.py` | 本机静态资源、`/health`、`/api/resolve` 与有界缓存 |
| `resolve.py` | 四平台公开房间解析、临时播放源与主播资料 |
| `douyu-sign.cjs` | 斗鱼公开页签名辅助脚本，由受权限限制的 Node 子进程执行 |
| `vendor/` | mpegts.js 1.8.2 与 Apache-2.0 许可证 |

当前播放器只使用 FLV，未加载 HLS 库。历史 HLS 实验和 iframe 探针保留在本地研究归档，不随本仓库分发。

Safari 的 MSE 直播音轨可能绕过 `MediaElementAudioSourceNode`（[WebKit #180696](https://bugs.webkit.org/show_bug.cgi?id=180696)），因此仅接增益节点不能保证调音有效。iPhone / iPad（包括桌面浏览模式）现在保持原视频音轨静音，截取同一次 FLV 请求中 mpegts.js 生成的音频分片，重建完整音频 MP4 的索引和时长，独立解码为 PCM，再经过每路增益播放，按视频时钟调度。文件解码使用 MediaInfo 报告的原始 AAC 配置，避免把 AAC-LC 写成播放器用于 MSE 切换的 HE-AAC 兼容配置。输出音量为「每路音量 × 整体音量」，无需第二次请求直播源。

分片接入适配器绑定随项目分发的 mpegts.js 1.8.2 主线程 MSE 控制器；解复用仍可使用 Worker。升级播放器时需要重新检查适配器。首次开声及回到前台后可能需要点按页面以恢复音频。缓冲、暂停和重连会停止旧音频，解码队列有大小限制。如果兼容解码失败，则停掉 PCM 并切回原声音轨，禁用该路无效的精细音量输入，显示错误类型及编码；Safari 可能要求再次点按播放，原声模式用设备音量键调整。其他浏览器保留原生音量控制。

音量与同步回归：在项目根目录运行 `node --test website-live-wall/tests/audio.test.cjs website-live-wall/tests/stream-audio.test.cjs website-live-wall/tests/audio-file.test.cjs`。

实际 FLV 集成检查需要 Playwright 和一个 Chromium 浏览器。先用 FFmpeg 生成测试流：`ffmpeg -f lavfi -i testsrc=size=320x180:rate=24 -f lavfi -i sine=frequency=440:sample_rate=48000 -t 18 -c:v libx264 -preset ultrafast -pix_fmt yuv420p -g 24 -c:a aac -b:a 96k -f flv tone.flv`；然后运行 `node website-live-wall/tests/stream-audio.browser.cjs tone.flv`。可通过 `PLAYWRIGHT_MODULE`、`CHROMIUM_PATH` 环境变量指定现有模块及浏览器。检查使用真实 mpegts.js、FLV 分片和音频解码，测量 1% / 100% 信号强度、静音和暂停清理；模拟 iPad 身份的 Chromium 检查仍不代替 iPad Safari 真机验收。

实际直播样本可设置 `LIVEWALL_REAL_STREAM=1` 运行同一脚本，使用相同的已解码 PCM 比较增益，避免直播内容变化影响测量；`LIVEWALL_DECODE_FAILURE=1` 验证解码失败后的原声恢复和静音。可选 `LIVEWALL_AUDIO_FILE_OUTPUT` 将一次重封装的音频文件保存到指定本地路径，供独立解码器验证。缺少 Web Audio API 的 WebKit 构建无法用于音频验收。

本次离线回归使用隔离 Chromium、合成房间资料和 canvas 动态视频，已覆盖三路同时播放、暂停隔离、调音、重连竞态、关闭时请求取消、历史追加与 390px 布局。未重新验证真实平台、实际扬声器、其他浏览器或其他网络。

平台解析规则和临时地址可能变化，失败时先确认房间在播，再尝试重连或去原站查看。长时间稳定性、地址到期自动恢复、跨网络、Windows / Safari 和公网部署仍未验收。总体说明见 [项目 README](../README.md)。
