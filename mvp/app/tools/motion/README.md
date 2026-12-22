# Mesh2Motion 動作 → CatMaster 通用人形動作片段（CR-0014）

1. 取得來源（CC0 動作）：git clone --depth 1 https://github.com/Mesh2Motion/mesh2motion-app
2. 解壓 meshopt（需 Node；先在任意資料夾 npm i @gltf-transform/core@4 @gltf-transform/extensions@4 meshoptimizer）：
   node decompress_meshopt.mjs mesh2motion-app/static/assets/human/animations ./anim_raw
3. 轉換（需 Python 3 + numpy + scipy）：
   python convert_mesh2motion.py anim_raw/greeting.glb ../../assets/motions/greeting.json --skeleton mesh2motion-app/static/assets/human/skeleton.glb
   （循環動作直接轉；--once 只是在 JSON 標記 loop=false，App 以 src/motion/player.js 的 MOTIONS 表為準）

輸出格式 cm-humanoid-motion v1：
- bones[VRM 人形骨名]：每幀四元數 D(t) = 來源骨世界旋轉 × 來源靜止（T 姿勢）世界旋轉⁻¹（30 fps）
- restDir[骨名]：來源靜止骨方向（世界座標、模型面向 +Z、左手 +X，和 VRM 1.0 相同）
- hips：hips 位移 ÷ 來源腿長（已去除水平漂移，原地動作）
- 胸椎鍵 spine_02 / spine_03：執行期依目標 VRM 是否有 upperChest 決定對應

執行期（src/motion/retarget.js）再依每一隻 VRM 自己的靜止骨架重定向，不綁定特定模型。
