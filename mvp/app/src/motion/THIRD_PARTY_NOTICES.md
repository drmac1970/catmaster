# 第三方授權標示（src/motion 與 assets/motions，CR-0014）

## Mesh2Motion（動作素材與骨架命名參考）
assets/motions/*.json 由 Mesh2Motion 的人形動作庫（static/assets/human/animations/*.glb）離線轉換而來
（轉換工具：tools/motion/convert_mesh2motion.py；只轉存骨骼旋轉與 hips 位移，不含任何模型或貼圖）：
https://github.com/Mesh2Motion/mesh2motion-app （查閱版本：commit 342da14956893dab0d2a4687588c2ce09f423e01，2026-11-29）

採用的 8 個動作來源檔：idle-a.glb、greeting.glb、cheer-two-arms.glb、clapping.glb、idle-talking.glb、head-nod.glb、bow.glb、walk-female.glb。

授權原文（LICENSE-CC0.MD）：
> All 3d models, blend files, rigs, animations
>
> CC0 1.0 Universal
> By marking the work with a CC0 public domain dedication, the creator is giving up their copyright and allowing reusers to distribute, remix, adapt, and build upon the material in any medium or format, even for commercial purposes.

README「Licenses」節原文：
> The code and platform are all licensed under the very permissive MIT license. The art assets (3d models, rigs, animations) are all licensed under CC0.

CC0 不要求標示；此處仍註明來源以便追溯。src/motion 的重定向與播放程式為 CatMaster 自有程式，
沒有複製 Mesh2Motion 的程式碼（Mesh2Motion 程式為 MIT，Copyright (c) 2025 Scott Petrovic）。

注意：Mesh2Motion 的 static/assets/human/variations/ 內含其他來源的角色模型（例如 sintel.glb），授權可能不同；CatMaster 沒有使用任何 variations 模型。

## 執行期依賴
- three.js（MIT）：AnimationMixer、QuaternionKeyframeTrack、crossFadeTo。
- @pixiv/three-vrm（MIT）：正規化人形骨（normalized humanoid bones）、springBoneManager、expressionManager。

## 離線轉換工具的開發依賴（只在轉換時使用，不打包進 App）
- @gltf-transform/core、@gltf-transform/extensions（MIT）：讀寫 GLB，移除 EXT_meshopt_compression。
- meshoptimizer（MIT）：解壓 Mesh2Motion 的 meshopt 壓縮。
- numpy / scipy（BSD-3）：四元數與骨架世界矩陣計算。
