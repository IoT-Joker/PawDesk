# PawDesk · 猫爪桌面

让一只猫坐在 Windows 桌面上。你在别的窗口打字，它就把爪子伸到键盘上。打开游戏或听歌时，还能换成手柄和打碟台。

**Windows x64 便携版**　[GitHub 下载](https://github.com/IoT-Joker/PawDesk/releases/latest/download/PawDesk.exe)　·　[Gitee 下载](https://gitee.com/git_Joker/PawDesk/releases/download/latest/PawDesk.exe)　·　[版本记录](https://github.com/IoT-Joker/PawDesk/releases)　·　[素材与署名](ASSETS.md)

<p align="center">
  <img src="docs/typing.png" width="32%" alt="黑猫按下 A 键，爪边浮出同色的猫球气泡">
  <img src="docs/handover.png" width="32%" alt="两只猫面对面换班">
  <img src="docs/dj.png" width="32%" alt="打碟的异瞳白猫">
</p>

## 资源占用

0.1.3 在键鼠互动和换班时保持快速刷新。停止操作后逐步降低绘制频率，打盹时保留呼吸和摆尾，收到输入就请求下一帧。隐藏时停止绘制。程序只预载当前模式需要的外设，打盹或隐藏时清理不用的图层，并向支持此功能的 WebView2 请求低内存模式。再次互动时恢复常规内存策略。

0.1.2 将日常图层、弯爪和双猫交接改为矢量素材。画面随 EXE 打包，切换猫咪不用联网下载素材。键盘、手柄和打碟台会按需绘制并缓存。

## 动作与互动

右键猫咪或托盘图标，勾选「跳舞」即可循环播放 8 秒舞步，再点一次停止。15 只猫都能跳，换猫和重启后会保留开关。键鼠模式下，打字和点击时先响应按键，停手后自动接着跳。「暂停互动」会暂停舞步，「减少动画」会减小动作幅度并取消跳跃。

从 0.1.5 起，按键气泡跟着猫咪换花色。黑猫有黄绿色的眼睛，三花猫有橘黑相间的耳朵。键盘、鼠标和手柄的按键名称会显示在猫球的肚子上。长键名会撑宽气泡，同时按下的相邻键会自动排开。左右镜像时，文字仍然正向显示。

![15 只猫与各自的猫球气泡对照](docs/key-bubbles.png)

轻敲一个键后，另一只爪会收起来等你打下一个字。移动鼠标时，猫会先伸爪去抓，再跟着挪动身体。把鼠标移到猫身上轻轻来回移动，还能看到耳朵跟着动。闲置约 25 秒后猫会闭眼打盹。

双猫换班约 9.88 秒，切换键盘、手柄或打碟台时会花约 1.87 秒推走旧设备、搬来新设备。在「键鼠互动」打开「减少动画」可以跳过这些长动作。

## 开始使用

将 `PawDesk.exe` 放在有写入权限的独立文件夹，双击运行。适用于装有 Microsoft Edge WebView2 运行时的 Windows 10/11 x64。设置、窗口位置及待安装的更新保存在程序旁边的 `runtime` 目录。移动程序时，先从托盘退出，如需保留设置请一起移动该目录。

- **双击猫咪**打开设置，按住拖动调整位置。首页可以预览不同猫咪、外设和舞步。
- **右键猫咪或托盘图标**打开快捷菜单，点击头像换猫，或直接切换模式、跳舞、暂停和隐藏。找不到猫时，打开托盘菜单的「更多操作 → 找回猫咪」。中键点击托盘图标可打开 Windows 原生菜单。
- **键鼠互动**默认只做匿名轻拍。打开「键鼠互动 → 全局键位跟随」后，在其他应用打字也会按到对应键位。可以单独关闭按键气泡、显示数字键盘、左右镜像，或开启键鼠音效。
- **猫咪图鉴**可选择 15 只猫，改名、收藏、开启双猫交接动画与猫叫。在「轮换计划」设置间隔或每天的换班时间。
- **游戏手柄**响应 XInput 手柄，提供蓝莓紫、香草白和复古街机三种外观。**音乐律动**在本机分析系统正在播放的音频强度，无需麦克风，也不附带曲目。
- 在「桌面行为」设置登录时启动、鼠标穿透、绿幕和指定应用全屏时自动隐藏。

<p align="center">
  <img src="docs/settings.png" width="62%" alt="设置首页，含当前猫咪、外设和跳舞预览">
  <img src="docs/quick.png" width="34%" alt="猫咪和托盘共用的快捷菜单">
</p>

### 隐私

键位跟随只用当前按键状态驱动画面。应用不保存按键历史，也不上传输入内容或系统音频。程序会尝试识别系统标记的密码框，但部分网页和自绘输入框可能没有标记。共享屏幕或输入敏感信息前，请开启「隐私模式」或暂停互动。只关闭气泡时，爪子的落点仍然可见。

### 更新如何生效

启用自动更新后，每次启动先检查 [GitHub Releases](https://github.com/IoT-Joker/PawDesk/releases/latest)。0.1.7 增加了 [Gitee 发行版](https://gitee.com/git_Joker/PawDesk/releases)作为第二个来源。GitHub 检查或下载失败时尝试 Gitee。如果 GitHub 已经提供有效的签名清单，Gitee 只用于下载该版本的程序。两个直连来源分别最多等待 5 秒检查版本、45 秒下载程序。

两个直连来源都失败时，已配置绿联 NAS 的版本会在独立的 WebView2 私密会话里访问分享页。绿联检查最多再等 35 秒，下载最多再等 120 秒。所有来源共用同一套签名和文件校验，只有更高版本可以安装。更新完成后才显示桌宠。离线时可继续使用本地版本。

0.1.6 只支持 GitHub 和绿联 NAS，升级到 0.1.7 后才会自动尝试 Gitee。手动下载时可以选择上方的 Gitee 链接。两个发行站点使用相同的程序和签名清单。

如果你使用 0.1.5 或更早的版本且连不上 GitHub，请先从托盘退出，手动用发布者提供的 0.1.6 或更高版本替换原来的 `PawDesk.exe`，保留旁边的 `runtime` 文件夹。

运行中每 6 小时后台检查一次，下载完成后在下次启动时安装。也可以在「版本与更新」点击「立即重启更新」。运行中不会强制重启。关闭「自动更新」后跳过启动检查、定时检查和自动安装，仍可手动检查和安装。

首次从 0.1.3 或更早版本升级时，旧版仍使用原来的流程。在「版本与更新」点击「检查更新」，等下载完成后点击「立即重启更新」。

程序用内置公钥验证 `latest.json` 的 Ed25519 签名，再核对应用、平台、版本、文件长度和 SHA-256。启动前会重新验证。若新程序无法启动或在窗口就绪前退出，会尝试恢复上一版。可在 `runtime/updates` 查找备份 `PawDesk.previous` 和故障说明 `last-error.txt`。更新清单独立签名，当前 EXE 未使用 Windows Authenticode 证书。

## 从源码构建

在 Windows x64 上准备 Rust stable MSVC、Visual Studio C++ 构建工具、Windows SDK 和 WebView2。前端随 Rust 一起编译进 EXE。资源检查脚本使用 Node.js，无需安装 npm 包。

```powershell
node tools/check-assets.cjs
node tools/check-motion.cjs
node tools/check-clock.cjs
node tools/check-dance.cjs
cargo test --release --locked
cargo clippy --all-targets --release --locked -- -D warnings
cargo build --release --locked
.\target\release\pawdesk.exe --verify
```

`--verify` 在单独的 `verification` 目录使用模拟输入检查画面和设置，输出桌宠画布与 JSON 结果。开头会静置约 28 秒，检测打盹时的绘制频率和第一次按键的唤醒耗时。普通运行不导出画面。开发时可用 `--settings` 打开设置。维护者发布说明见 [发布指南](docs/RELEASE.md)。

## 致谢

猫咪、外设和音效由 [Chingyim / Clack Clack](https://github.com/Chingyim/Clack-Clack) 授权使用，详见[素材与署名](ASSETS.md)。PawDesk 的程序、设置和版本发布由本项目独立维护。
