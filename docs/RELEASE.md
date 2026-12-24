# 维护者发布指南

## 版本与构建

1. 在 Windows x64 的发布账号下，将 `Cargo.toml` 和 `tauri.conf.json` 的版本同步调高，使用三个整数字段，例如 `0.1.1`。运行 `cargo check` 更新 `Cargo.lock`，核对并提交变更。
2. 在 PowerShell 7 运行下方命令。脚本使用已安装的 Rust 工具链、Clippy、Node.js 和 WebView2，依次检查素材、运行测试、编译、打开自测窗口，最后签署版本清单。自测应在可交互的 Windows 会话中进行。
3. 检查 `.release/dist/v版本号` 的两个文件。请保持文件名和内容不变，避免在签署清单后再次修改 EXE。

```powershell
.\tools\prepare-release.ps1 -Notes '本次更新的简短说明'
```

## Gitee 发行版

0.1.7 默认使用 [git_Joker/PawDesk](https://gitee.com/git_Joker/PawDesk)。0.1.6 的程序只支持 GitHub 和 NAS。发布构建时不需要提供 Gitee 凭据。仅在维护其他镜像时才用编译环境变量 `PAWDESK_GITEE_REPO` 覆盖默认仓库，格式为 `所有者/仓库名`。客户端先访问 GitHub，失败后尝试 Gitee，最后尝试已配置的 NAS。每个直连来源启动检查最多 5 秒、程序下载最多 45 秒。

将同一份已签名的 `latest.json` 和 `PawDesk.exe` 上传至 Gitee 正式发行版，标签与 GitHub 一致，例如 `v0.1.7`。客户端按 [Gitee 发行版附件路径](https://blog.gitee.com/2022/08/18/update/)读取 `releases/download/latest/latest.json`。如果 GitHub 已经提供可信清单，只向 Gitee 请求该清单指定版本的 `releases/download/v版本号/PawDesk.exe`。只有原始签名和程序散列均匹配才可安装，仓库名不会改变签名中的产品标识。

同步时让两边的主分支和版本标签指向相同的已发布提交。先上传程序，最后上传清单。发布机可用以下命令匿名下载并核对签名、大小、摘要和本地文件。检查不会安装或发布程序。默认比对当前源码版本。如果候选版还未发布，可在执行前设置 `$env:PAWDESK_VERIFY_GITEE_VERSION='0.1.6'` 来验证上一正式版，完成后清除此变量。它只影响这个测试。

```powershell
cargo test --locked --release update::tests::gitee_release_readback -- --ignored --exact --nocapture
```

## 绿联备用来源

正式版使用一个长期有效、允许匿名下载的 `PawDesk` 文件夹分享。配套的文件收集邀请须指向同一目录并按上传人名称分文件夹。请只在此目录存放公开发行包。读链接会进入 EXE，收集链接只供发布机使用。绿联网页、链接有效期或权限变化都可能使备用通道失效。

发布机从 `.release/ugreen.dpapi` 读取当前 Windows 用户加密的 `share` 和 `collect` 配置。`prepare-release.ps1` 只把读链接作为 `PAWDESK_NAS_SHARE` 传给 Cargo。没有设置该变量的构建跳过 NAS。切勿将邀请地址、含链接的明文配置或密钥提交到仓库。

发布机需要 Chrome 或 Edge。首次启用时先将一个已签名版本放在 `PawDesk/PawDesk-v主.次.修订` 下。以后每个版本使用单独目录。签署后，先准备 GitHub 草稿，再执行以下命令。

```powershell
.\tools\publish-nas.ps1 -Mode Publish
```

该命令验证签名、文件哈希和 EXE 内的只读地址，查重后只上传对应版本的两个文件。随后使用客户端的 WebView2 代码匿名下载，逐字节比对，并复查同版本不会下载 EXE。发布等于立刻让备用通道可见。若上传完成但读回中断，用 `-Mode Readback` 重验。默认的 `-Mode Check` 只核对本地包和远端目录。请勿重复上传同一版本。

## GitHub 上传与验收

将本次提交推送到 [PawDesk](https://github.com/IoT-Joker/PawDesk)。创建以 `v` 开头的版本标签和 GitHub Release 草稿，目标设为本次提交。上传 `PawDesk.exe` 和 `latest.json`，检查附件大小及 SHA-256。确认后发布为 Latest 正式版。旧客户端通过[固定清单地址](https://github.com/IoT-Joker/PawDesk/releases/latest/download/latest.json)查找版本，只接受版本号更高且签名有效的文件。

在可写的测试目录运行上一版，在「版本与更新」检查进度。下载完成后重启，核对版本、设置与 `runtime/updates/PawDesk.previous`。如果已发布版本有问题，请提高版本号发布修复版。已安装的新客户端会拒绝降级。

## 签名密钥

客户端内置的 `src/release.pub` 是公开验证密钥。发布机上的 `.release/signing.dpapi` 受 Windows 当前用户的 DPAPI 保护，请妥善备份账号恢复材料和加密密钥。只复制加密文件到另一台机器可能无法解密。任何时候都不要将密钥文件、个人设置或 `runtime` 上传到仓库、Release 或共享日志中。

首次建立独立发行渠道时才使用 `tools/sign.ps1 -Initialize`。已发布渠道必须保留同一密钥。丢失私钥时，现有客户端无法自动信任使用新密钥签署的版本。
