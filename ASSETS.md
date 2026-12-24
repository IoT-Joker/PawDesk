# 素材与署名

PawDesk 的猫咪、原版外设素材、动作参考和音效来自 Chingyim 的 [Clack Clack](https://github.com/Chingyim/Clack-Clack) Windows v0.2.45。新版外设沿用原有操作坐标，重新绘制了外观。感谢原作者授权这些素材随 PawDesk 的公开仓库与 Windows 发行版发布。相关素材的权利归各自权利人所有。如需在其他项目中使用，请另行取得授权。

| 位置 | 内容 |
| --- | --- |
| `web/vectors/cats.json` | 15 只猫的身体和表情 |
| `tools/draw-gear.cjs`、`web/vectors/gear.json` | PawDesk 重新绘制的外设，沿用原有的键位、握点和图层边界。运行 `node tools/draw-gear.cjs` 生成图层 |
| `web/studio.svg`、`web/badge.svg` | 设置首页的窗景和猫咪标志 |
| `web/vectors/paws.json` | 每只猫的 48 种左右收爪轮廓 |
| `web/vectors/shared.json`、`web/vectors/actors/` | 双猫交接的共用轮廓、毛色细节和逐帧绘制顺序 |
| `web/tracks.js` | 从获授权的画面和动作采样中取得的坐标、时间和左右爪分工，供逐帧插值 |
| `web/layers.js` | 图层边界、眼睛位置、按键与控制器坐标 |
| `web/mark.png`、`icons/icon.ico` | 由黑猫形象制作的图标 |
| `web/sound/` | 三种键盘音效、两种鼠标音效和双猫交接时的猫叫 |
| `docs/*.png` | PawDesk 桌宠实机画面与设置页预览，包含上述素材 |

PawDesk 使用独立的 Windows 后端、画面合成、动作控制、设置页和更新服务逻辑。仓库中没有 Clack Clack 的安装包、原版应用脚本或其更新程序。

## 矢量素材格式

这些 JSON 随程序一起打包，使用本地资源地址读取。每项包含路径、颜色、渐变、变换或绘制属性，由 `web/vectors.js` 在 Canvas 上绘制。静态图层和爪形的 `items` 按名称引用同一文件里的 `ops`。爪形按左右爪、八个高度和三个横向位置排列。

换班的 `resident` 和 `visitor` 分别是离开的猫和接班的猫。时间点位于 `web/tracks.js` 的 `frames.times`。每个时间点按序读取一组整数索引。非负索引对应 `shared.json`，负索引 `i` 对应本猫的 `ops[-1-i]`。换班结束后，这两只猫的动作数据可被回收。
