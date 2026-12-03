# TAP RUSH 点击狂飙 · 现场互动点击赛车游戏

https://github.com/user-attachments/assets/9495780d-ea3e-4a19-b978-616a7a7f1301

<sub>▶ Trailer (10s, with sound) · 预告片（10 秒，有声音）— also in the repo / 文件也在仓库里：[tap-rush-trailer.mp4](tap-rush-trailer.mp4)</sub>

**How it plays / 实际玩法演示：**

![TAP RUSH demo](tap-rush-demo.gif)

**What is this? / 这是什么？**
A live-event tap-racing game with an F1-style big screen. 100–500 people scan a QR code on stage, join from their phones, and tap as fast as they can — their cars race on the big screen in real time, ending with a podium. Bilingual (中文 / English), zero dependencies (Node.js only).
一个现场活动用的 F1 风格点击赛车游戏：观众扫码加入，用手机狂点屏幕，大屏上的赛车实时竞速，最后颁奖。中英双语，零依赖。

玩家用手机扫码加入，比赛时拼命点屏幕，大屏幕上的赛车就跑得越快；60 秒后出名次、领奖台。
中英双语，设计目标 100–500 人同时玩（已在线上免费服务器实测 400 个并发连接完成整场比赛，0 掉线）。**零依赖**，只需要安装 Node.js。

## 三个页面

| 页面 | 地址 | 谁用 |
|---|---|---|
| 大屏 | `/screen` | 投影仪 / 大屏电脑，按 **F** 键全屏 |
| 玩家 | `/`（二维码指向这里） | 观众手机 |
| 主持人 | `/host` | 主持人（手机或电脑），需要密码 |

## 一、先在自己电脑上试玩（5 分钟，免费）

1. 安装 Node.js（https://nodejs.org ，选 LTS，版本 18 以上即可）。
2. 打开终端，进入本文件夹，运行：
   - Mac / Linux：`HOST_PASSWORD=你的密码 node server.js`
   - Windows（PowerShell）：`$env:HOST_PASSWORD="你的密码"; node server.js`
3. 终端会打印几个地址。**用「局域网」那个地址**（形如 `http://192.168.1.8:3000/screen`）在电脑上打开大屏——不要用 localhost，否则二维码手机扫不到。
4. 手机连同一个 Wi‑Fi，扫大屏上的二维码加入。
5. 电脑上打开 `http://电脑IP:3000/host`，输入密码，点「添加机器人」可以先看效果，点「开始发车」开跑。

## 二、部署到公网（活动当天用，推荐）

活动现场几百人用手机，最稳的做法是把服务放到公网服务器，大家用自己的 4G/5G 或现场 Wi‑Fi 访问。

**Google Drive 不能用来运行这个游戏**（它只能存文件，不能跑服务器程序）。可选方案：

- **方案 A：云平台（最省事）**：Render、Railway、Fly.io 之类。大致步骤：把本文件夹上传到一个 GitHub 仓库 → 在平台新建 Web Service 并连接该仓库 → 启动命令填 `node server.js`（或直接用自带的 `Dockerfile`）→ 添加环境变量 `HOST_PASSWORD` → 部署后会得到一个 `https://xxx.onrender.com` 之类的网址。
  - 各平台的价格和免费额度经常变，**请以官网当前页面为准**。注意免费方案可能会"闲置休眠"，活动前请先打开网址唤醒，并确认支持 WebSocket（上述平台一般都支持）。
  - 只需要活动前后几天，用完可以删除，花费通常很低。
- **方案 B：租一台便宜的云服务器（VPS）**：装 Node.js，上传本文件夹，运行 `HOST_PASSWORD=xxx PORT=80 node server.js`（或用 pm2 / systemd 守护）。想要 https 的话前面放 Caddy / Nginx。
- **方案 C：现场局域网**：自己电脑当服务器，所有手机连同一个 Wi‑Fi。免费，但要确认场地 Wi‑Fi 没有开"客户端隔离"，且几百台手机同时连 Wi‑Fi 往往很卡。**不建议用于 100 人以上。**

部署好后，用**公网网址**打开 `/screen`，二维码会自动指向它。

## 赛道与声音

**赛道**（主持人页「比赛设置」里选，比赛进行中不能改）：雪邦 Sepang、新加坡滨海湾街道赛道、体育场跑道（8 条跑道）、直线赛道。前三种是示意图，形状为简化绘制，不是官方地图。赛车沿赛道跑圈，前 5 名显示名字，其余显示车号。

**声音**：全部由浏览器实时合成（原创，无版权问题，无需音频文件）——倒计时哔声、发车和弦、紧张的电子赛车音乐（随比赛进程加层、加速）、最后 10 秒上升警报和滴答、终点号角欢呼、领跑者变化提示音，引擎声会跟着领跑者的点击速度变化。
- **浏览器要求先点击一次页面才能发声**：打开大屏后，请在大屏上点一下鼠标或按任意键。左上角会提示"点击一下屏幕，开启声音"。
- 大屏快捷键：**M** 静音 / 取消静音，**↑ ↓** 调音量，**F** 全屏。记得把电脑声音输出接到场地音响。
- 主持人页可以关闭大屏声音。
- 想换配乐：把**有授权**的音乐文件（mp3/m4a/aac/ogg/wav，文件名随意）放进 `public/audio/`，重新部署后，在主持人页“比赛设置 → 配乐 Soundtrack”下拉选择并保存即可（可先点“试听”）。选“内置合成音乐”换回默认。倒数、起跑、最后 10 秒、终点等音效仍保留。另外，文件名为 `lobby.*` 的音乐会在大厅等待时播放。

## 三、活动当天流程

1. 提前 1 小时：打开公网网址的 `/screen` 投到大屏，按 F 全屏，**点一下屏幕开启声音**并试听；用手机打开 `/` 试扫码；主持人打开 `/host`。
2. 在主持人页「比赛设置」里改成活动名称（中英文）、赛段名、时长，点保存。
3. 请观众扫码、输入昵称。大屏左边会显示已加入人数和最新加入的昵称。
4. 人齐后点「▶ 开始发车」→ 6 秒发车灯 → 灯灭开跑。
5. 结束后大屏自动显示领奖台和前 10 名。想再跑一场：点「回到大厅」（保留玩家）。
6. 要成绩表：主持人页「下载成绩 CSV」（Excel 可直接打开，含全部名次）。

## 四、重要设置

- **每人每秒最多计 N 次点击**（默认 14）：服务器会限制单个玩家的点击速度，防止用脚本/连点器刷分。人手极限约 8–12 次/秒；想更严格可以调到 10–12。
- **每圈点击数**（默认 25）：数字越小，圈数越多、画面越热闹。
- **比赛时长**默认 60 秒，可在 10–600 秒之间调整。
- 大屏赛道只显示前 22 名；左侧排名每 5 秒翻页展示前 30 名；参赛人数不限于 22。
- 把 `HOST_PASSWORD` 改掉，别用默认的 `admin`。

## 五、压测（部署后建议做一次）

```
node tools/loadtest.js <端口> <主持人密码> <模拟人数> <比赛秒数>
# 例：node tools/loadtest.js 3000 你的密码 300 20
```

脚本会模拟玩家加入并狂点，并报告延迟和成绩。**压测会清空当前所有玩家，不要在正式活动进行时运行。**
注意这个脚本连的是 `localhost`，要压测公网服务器，请在服务器上运行它。

## 六、常见问题

- **手机扫码打不开**：大屏是不是用 localhost 打开的？要用公网网址或局域网 IP。
- **玩家页提示连接中**：网络波动，页面会自动重连，玩家的点击数和名次不会丢。
- **服务器重启了怎么办**：比赛数据在内存里，重启会丢失，玩家需要重新扫码。活动期间不要重启。
- **同名的人**：允许重名，大屏会显示车号区分。

## 七、已知限制

- 单个服务器进程，适合 500 人左右；上千人需要更强的机器，或者再做优化。
- 数据不持久化（不用数据库）。成绩请在每场结束后下载 CSV。
- 手机端靠服务器统计点击；如果某位玩家网络很差，点击会延迟到达，但不会丢失。

## 八、声明 · Notice

- **用途 / Use**：仅供内部活动使用，版权保留，详见 [LICENSE](LICENSE)。 Internal event use only; all rights reserved — see [LICENSE](LICENSE).
- **非官方 / Unofficial**：这是一个 F1 风格的粉丝向作品，与 Formula 1 及其赛事、车队、赞助商没有任何关联，也未获其授权或认可。F1 相关的名称、标志和商标属于各自的权利人。 This is an unofficial, fan-made, F1-style project, not affiliated with, authorized or endorsed by Formula 1, its events, teams or sponsors. F1-related names, logos and trademarks belong to their respective owners.
- **赛道 / Circuits**：大屏上的赛道（雪邦、新加坡等）只是示意图，不是官方赛道图。 The circuits shown on screen are schematic illustrations, not official track maps.
