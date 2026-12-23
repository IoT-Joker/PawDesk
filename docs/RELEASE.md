# 维护者发布指南

## 版本与构建

1. 在 Windows x64 的发布账号下，将 `Cargo.toml` 和 `tauri.conf.json` 的版本同步调高，使用三个整数字段，例如 `0.1.1`。运行 `cargo check` 更新 `Cargo.lock`，核对并提交变更。
2. 在 PowerShell 7 运行下方命令。脚本使用已安装的 Rust 工具链、Clippy、Node.js 和 WebView2，依次检查素材、运行测试、编译、打开自测窗口，最后签署版本清单。自测应在可交互的 Windows 会话中进行。
3. 检查 `.release/dist/v版本号` 的两个文件。请保持文件名和内容不变，避免在签署清单后再次修改 EXE。

```powershell
.\tools\prepare-release.ps1 -Notes '本次更新的简短说明'
```

## 上传与验收

将本次提交推送到 [PawDesk](https://github.com/IoT-Joker/PawDesk)。创建以 `v` 开头的版本标签和 GitHub Release 草稿，目标设为本次提交。上传 `PawDesk.exe` 和 `latest.json`，检查附件大小及 SHA-256。确认后发布为 Latest 正式版。旧客户端通过[固定清单地址](https://github.com/IoT-Joker/PawDesk/releases/latest/download/latest.json)查找版本，只接受版本号更高且签名有效的文件。

在可写的测试目录运行上一版，在「版本与更新」检查进度。下载完成后重启，核对版本、设置与 `runtime/updates/PawDesk.previous`。如果已发布版本有问题，请提高版本号发布修复版。已安装的新客户端会拒绝降级。

## 签名密钥

客户端内置的 `src/release.pub` 是公开验证密钥。发布机上的 `.release/signing.dpapi` 受 Windows 当前用户的 DPAPI 保护，请妥善备份账号恢复材料和加密密钥。只复制加密文件到另一台机器可能无法解密。任何时候都不要将密钥文件、个人设置或 `runtime` 上传到仓库、Release 或共享日志中。

首次建立独立发行渠道时才使用 `tools/sign.ps1 -Initialize`。已发布渠道必须保留同一密钥。丢失私钥时，现有客户端无法自动信任使用新密钥签署的版本。
