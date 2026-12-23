# 素材与署名

PawDesk 的猫咪、外设图像和音效来自 Chingyim 的 [Clack Clack](https://github.com/Chingyim/Clack-Clack) Windows v0.2.45。感谢原作者授权这些素材随 PawDesk 的公开仓库与 Windows 发行版发布。相关素材的权利归各自权利人所有。如需在其他项目中使用，请另行取得授权。

| 位置 | 内容 |
| --- | --- |
| `web/layers/` | 15 只猫咪的身体、表情、爪子，以及键盘、鼠标、手柄和打碟台的透明图层 |
| `web/animation/` | 每只猫的进场、转身、对峙、离场和坐下图集，以及收爪时的各个角度 |
| `web/tracks.js` | 从获授权的画面和动作采样中取得的坐标、时间和左右爪分工，供逐帧插值 |
| `web/layers.js` | 图层边界、眼睛位置、按键与控制器坐标 |
| `web/mark.png`、`icons/icon.ico` | 由黑猫形象制作的图标 |
| `web/sound/` | 三种键盘音效、两种鼠标音效和双猫交接时的猫叫 |
| `docs/*.png` | PawDesk 实机画面，包含上述素材 |

PawDesk 使用独立的 Windows 后端、画面合成、动作控制、设置页和更新服务逻辑。仓库中没有 Clack Clack 的安装包、原版应用脚本或其更新程序。
