# 第三方授權標示（src/lipsync，CR-0012）

## uLipSync（演算法移植）
mfcc.js 的 MFCC 特徵擷取流程（預強調、Hamming 窗、FFT、梅爾濾波器組、DCT）與 engine.js 的類別距離評分移植自 uLipSync：
https://github.com/hecomi/uLipSync

profiles/ulipsync-sample.json 取自 wLipSync（uLipSync 的 WebAudio 移植）範例 profile：
https://github.com/mrxz/wLipSync

The MIT License (MIT)

Copyright (c) 2021 hecomi
Copyright (c) 2024 Noeri Huisman

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## profiles/tts-Meijia-zh.json、profiles/tts-Samantha-en.json
由 CatMaster 的 tools/calibrate.mjs 自動產生：用 macOS 內建 TTS 聲音念出持續母音，取 MFCC 平均值。只含 12 維數值特徵，不含任何語音內容。
