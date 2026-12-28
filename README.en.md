<div align="center">

# CatMaster

**Turn your own cat into a 3D anime cat-person companion living on your desktop.**

Upload one cat photo, pick whether your cat is a girl or a boy — coat color, eyes, body proportions and outfits apply automatically.

<sub>macOS (Apple Silicon) · Windows 10 / 11 (64-bit) · v1.21.5 · Apache-2.0 · Electron + VRM + WebGPU</sub>

<sub><a href="./README.md">繁體中文</a> | <b>English</b></sub>

</div>

<p align="center">
  <img src="assets/readme/demo.gif" alt="13-second real demo: a 3D cat-person on the desktop → upload a cat photo from the main menu → adjust size in Advanced Settings → the cat-person waves hello → voice chat bar" width="440">
</p>
<p align="center">
  <sub><b>13-second real demo</b> (recorded on macOS, looping; Windows UI is the same)</sub>
</p>

<p align="center">
  <img src="assets/readme/showcase.png" alt="CatMaster in action: left is the 3D cat-person on a transparent always-on-top desktop, center is the main menu and cat collection, right is Advanced Settings (cat size, wardrobe, AI and voice)" width="880">
</p>
<p align="center">
  <sub><b>CatMaster on macOS</b> (Windows UI is the same; screenshot is from v1.20.0 and does not show the v1.21 V2 Blueprint tab or share card) — Left: transparent always-on-top desktop · Center: main menu · Right: Advanced Settings</sub>
</p>

<p align="center">
  <a href="https://github.com/drmac1970/catmaster/releases/latest">
    <img src="assets/readme/download-macos.png" alt="Download for macOS (Apple Silicon)" width="400">
  </a>
  &nbsp;
  <a href="https://github.com/drmac1970/catmaster/releases/latest">
    <img src="assets/readme/download-windows.png" alt="Download for Windows (Windows 10/11 64-bit)" width="400">
  </a>
</p>

<p align="center">
  <sub><b>macOS (Apple Silicon)</b>: <code>CatMaster-1.21.5-macOS-arm64.dmg</code> (~280 MB) ｜ <b>Windows</b>: installer ~271 MB, portable ~238 MB</sub><br>
  <sub><a href="https://github.com/drmac1970/catmaster/releases">All releases and SHA-256</a> ｜ Both platforms bundle their own runtime — no Node.js installation needed</sub>
</p>

> [!IMPORTANT]
> **The macOS build is signed with a Developer ID certificate by LiteSpring and notarized by Apple**: download `CatMaster-1.21.5-macOS-arm64.dmg`, drag **CatMaster** into your Applications folder, and open it directly. No Privacy & Security changes or right-click → Open workaround needed.

> [!TIP]
> **Windows**: if you see "Windows protected your PC", click **More info → Run anyway** (the Windows build is not code-signed yet). See [First launch](#first-launch) below.

## On your desktop in three steps

1. **Download and install** (pick your platform; both bundle their runtime — **no Node.js needed**)
   - **macOS (Apple Silicon: M1 or later)**: download `CatMaster-1.21.5-macOS-arm64.dmg` → open it, drag **CatMaster** into Applications → launch it from Applications (signed and notarized by Apple; no security settings to change).
   - **Windows (10 / 11, 64-bit)**: download and run `CatMaster-Setup-1.21.5.exe` (installer) or `CatMaster-Portable-1.21.5.exe` (portable, double-click to run).
2. **Upload a cat photo → choose girl or boy**: tap the cat-person's head **3 times** to open the main menu (the first two taps show "N more taps"; on first launch you can also click the hint pill at the bottom of the screen, which then collapses by itself). Click **"Upload cat photo"** — CatMaster reads coat colors, eye color, body type and mood locally on your computer, picks a name, hairstyle and outfit, and the cat-person appears on your desktop immediately.
3. **Connect an AI brain and start chatting (one-time setup)**: go to **Advanced Settings → AI Chat & Voice**, set the preset to **Local Ollama (free, no key)**, enter the model name you pulled following [Ollama setup](#ollama), then click Save → Test connection. After that, click **"Talk to my cat"** in the main menu to chat by typing or with the 🎤 button (collapse the input bar with **✕** or **Esc**; it stays out of your way). You can also pick OpenAI / xAI / OpenRouter with your own API key. On macOS there is also a one-click "Start local free AI" (Apple Silicon MLX) and a Taiwan-accent voice option — see [Platform feature matrix](#features).

> Daily use: normally only the cat-person stays on screen, and the name tag appears only when the menu is open. **Tap the head 3 times** to open the menu, **drag the cat** to move it, and use the **menu-bar / system-tray icon** to show, hide or quit. To chat, click **"Talk to my cat"** in the main menu; collapse the chat bar with **✕** or **Esc**, and it will not pop up by itself on the next launch.

## System requirements (both platforms)

| | macOS | Windows |
|---|---|---|
| OS | **macOS 13 or later, Apple Silicon** (M1 / M2 / M3 / M4; no Intel build) | Windows 10 / 11, 64-bit |
| Graphics | A working WebGPU device (Apple Silicon GPU + Metal is enough) | A working WebGPU device (keep Windows and GPU drivers up to date; Remote Desktop or VMs may not render the 3D scene properly) |
| Download size | DMG about **280 MB** | Installer about **271 MB**, portable about **238 MB** |
| First launch | A few seconds to load the 3D model, motions and textures (depends on your machine); does **not** download large models in the background | Same |
| Optional extras | For chat, install [Ollama](https://ollama.com) or enter an API key; without it you can still put the cat on the desktop, change outfits, play motions and preview voices | Same |

Actual file sizes and SHA-256 digests are listed on the [Releases page](https://github.com/drmac1970/catmaster/releases/latest) (Windows hashes in `SHA256SUMS.txt`, macOS hashes in `SHA256SUMS-macOS.txt`).

## CatMaster in three views

- **Transparent always-on-top desktop** — the cat-person lives in a transparent, frameless window that stays above other windows, with only the cat visible.
- **Main menu** — upload a cat photo → pick girl / boy → coat, eyes, body type, hairstyle and outfit are chosen automatically; your cat collection sits below.
- **Advanced Settings** — cat size, wardrobe and styling, AI chat and voice, motions and lip-sync are all tucked into a drawer so they never get in the way.

<a id="features"></a>
## Platform feature matrix

| Feature | macOS (Apple Silicon) | Windows |
|---|---|---|
| Upload cat photo → pick girl / boy → cat appears | ✅ Built in (fast local analysis of coat, eyes and pattern topology, applied to the built-in base body and outfits) | ✅ Built in (same) |
| Multi-cat collection, tap-3-times menu, drag to move, size 50%–160% | ✅ Built in | ✅ Built in |
| Outfits, hairstyles, body, age, coat fine-tuning | ✅ Built in | ✅ Built in |
| Motions, expressions, lip-sync, system tray, single instance | ✅ Built in | ✅ Built in |
| Cat-person share card (1080×1350 PNG with source link and V2 hint at the bottom) | ✅ Built in (main menu → "Share card"; fully offline) | ✅ Built in (same) |
| "V2 Blueprint" tab (V2 concept preview) | ✅ Built in (static description; waitlist opens a GitHub Discussion) | ✅ Built in (same) |
| Auto-update (checks for and downloads a new version at launch, applied on next launch; can be turned off in Advanced Settings, on by default) | ✅ Built in (updates are Developer ID-signed and Apple-notarized) | ✅ Built in (installer edition; portable users download the new file manually) |
| AI chat (text) | ✅ Built in UI; needs Ollama or an OpenAI-compatible API key | ✅ Built in UI; needs Ollama or an OpenAI-compatible API key |
| Cat's soul (tone) | ✅ Default "Boss mode": the cat is the master and you are its servant; switchable to Tsundere boss / Gentle companion / Aloof philosopher / Custom, and each cat can override it (in AI settings or the ✎ button in the collection) | ✅ Built in (same) |
| Voice playback (system voices) | ✅ macOS built-in `say`; Chinese voices depend on installed system voices (Taiwan accent preferred) | ✅ Windows built-in speech (System.Speech); Chinese voices depend on installed language packs |
| BlueMagpie-TTS (Taiwan accent) | ✅ Optional component (separate setup script, ~8 GB — see Developer section) | ➖ macOS-only optional component; Windows uses built-in speech |
| "Start local free AI" (MLX) | ✅ Optional (Apple Silicon; requires your own `~/CatMaster-3d/pipeline/cat2anime/.venv` Python environment) | ➖ Not built in; use Ollama on Windows |
| Full 8-stage "photo → generate new 3D model" pipeline (Advanced Settings → advanced photo generation) | ➖ Not bundled; bring your own local generation environment and models, not shipped with installers | ➖ Not bundled (same) |
| whisper.cpp voice input | ➖ Not bundled; text chat still works (advanced users can install it and set environment variables) | ➖ Not bundled (same) |

<a id="roadmap-v2"></a>
## Roadmap: CatMaster V2 (concept preview)

**V1 stays free and open source**, released under Apache-2.0. V2 is a cloud extension we are building and is still in development — there is **no pricing and no private beta slots yet**, and uploading a cat photo to generate a dedicated model is not available yet.

| V2 direction | V1 limitation it aims to solve |
|---|---|
| **My Cat Forge** | V1 re-skins a built-in base body with your cat's colors, eyes and build; V2 will generate a dedicated 3D cat-person from front / side / back views of your own cat, exportable as VRM. |
| **Expression & Motion Studio** | V1 has a generic motion library; V2 will add expressions, mouth shapes, ear and tail reactions unique to your cat, plus portable custom motion packs. |
| **Cat Brain Memory + Sync** | V1 keeps your collection and chat memory on this computer only; V2 will remember you and every cat's story across devices. |

**Want a heads-up when V2 opens?** Leave "+1" in the GitHub Discussions waitlist thread (no email needed; the V1 app sends no usage data):
👉 **<https://github.com/drmac1970/catmaster/discussions/1>**

### V2 seeds already in V1.21 (shown only when you want a little more)

- **"V2 Blueprint"** tab in the main menu: the in-app version of the roadmap above (static, offline, no tracking).
- **Contextual nudges** (dismiss with ✕ and they stay hidden): only appear after tweaking 3+ appearance settings, trying 3+ motions, finishing a second cat via "Transform again", or mentioning "more like my cat / three views / generate a custom cat-person" in chat; the clean default screen and normal use are never interrupted.
- **Cat-person share card**: main menu → "Share card" saves a 1080×1350 PNG whose footer always carries `github.com/drmac1970/catmaster` and "V2 My Cat Forge in development".

> V2 features, schedule and pricing are still assumptions and may change; any pricing will be announced before V2 launches and will not affect V1's free, open-source release.

## FAQ

<a id="first-launch"></a>
<details>
<summary><b>macOS or Windows blocked the first launch — what should I do?</b></summary>

The **v1.21.5 macOS build is signed with a Developer ID certificate by LiteSpring, runs with Hardened Runtime and is notarized by Apple**; the notarization ticket is stapled to both the app and the DMG. Normally you can download it from this repository's Releases page, drag **CatMaster** into Applications and open it directly — Gatekeeper will not block it and you do not need to change Privacy & Security settings.
- If macOS still warns you, the file probably did not come from the official Release, was downloaded incompletely, or was repackaged by a third party: compare the SHA-256 with `SHA256SUMS-macOS.txt` and re-download only from this repository's Releases page.
- The Windows build is not code-signed yet (no EV/OV certificate), so SmartScreen will prompt once on first launch; the installers are built from source by GitHub Actions in this repository and ship with `SHA256SUMS.txt` for verification.

**Windows (SmartScreen)**
1. Click **More info**.
2. Click **Run anyway**.
</details>

<a id="auto-update"></a>
<details>
<summary><b>How do updates work? Does auto-update do anything behind my back?</b></summary>

CatMaster enables **auto-update** by default: on each launch it checks [GitHub Releases](https://github.com/drmac1970/catmaster/releases/latest) in the background for a newer version; if one exists it downloads it automatically (progress is shown in **Advanced Settings → App updates**, and you can keep using the cat while it downloads). The update is applied on the **next launch**, or immediately when you press "Restart and update now". To turn it off, open **Advanced Settings → App updates** and uncheck the auto-check option; you can still check manually with "Check for updates".
- Update files come only from this repository's official Releases and are verified against the SHA-512 in the channel descriptor (`latest-mac.yml` / `latest.yml`); on macOS the system also verifies the Developer ID signature before replacing the app, and on Windows the NSIS updater installs the new installer build.
- **The Windows portable edition does not auto-update** — download the new portable file from Releases to replace it.
- V1 only performs this version check and download; it sends no usage data.
</details>

<a id="ollama"></a>
<details>
<summary><b>How do I chat with my cat for free? (Ollama setup, same on macOS and Windows)</b></summary>

Neither installer ships a large language model; chatting needs an OpenAI-compatible AI service. We recommend the free, local **Ollama**:

1. Install Ollama from <https://ollama.com/download> (macOS or Windows).
2. Open Terminal (PowerShell on Windows) and pull a model, for example:

   ```bash
   ollama pull qwen2.5:7b
   ```

   For Chinese conversation we suggest `qwen2.5:7b`; on 8 GB machines use `qwen2.5:3b` or `gemma3:4b`.
3. Back in CatMaster, open **Advanced Settings → AI Chat & Voice**:
   - **Preset**: "Local Ollama (free, no key)"
   - **baseUrl**: keep `http://127.0.0.1:11434/v1`
   - **model**: enter the model you pulled, e.g. `qwen2.5:7b` (replace the default `mistral`)
   - Click **Save** → **Test connection**; once you see "Connection OK" you can chat.
4. Ollama needs no API key. The first reply is a little slower while the model loads into memory.

> The macOS build also has a "Start local free AI" (MLX) button for Apple Silicon, which requires your own `~/CatMaster-3d/pipeline/cat2anime/.venv` Python environment; without it, Ollama works fine. Windows has no MLX — use Ollama. If Ollama is not configured yet, chat will say it cannot reach the AI, but photo upload, outfits, motions and voice previews still work.
</details>

<a id="api-key"></a>
<details>
<summary><b>Can I use my own API key?</b></summary>

Yes. In **Advanced Settings → AI Chat & Voice**, set the preset to OpenAI / xAI Grok / OpenRouter, or "Custom OpenAI-compatible endpoint", enter baseUrl, model and API key, then Save → Test connection.

The API key stays in your user settings on this computer (encrypted when the OS supports it), is never written into the project or source code, and is never sent to a CatMaster server (CatMaster operates no servers). With a cloud model, your messages go to the provider you chose under that provider's terms and pricing.
</details>

<details>
<summary><b>My cat-person makes no sound, or the voice sounds odd.</b></summary>

Both platforms use the **built-in system voices** first — no API key, works offline:

- **Windows**: uses **Windows built-in speech (System.Speech)**. If no Traditional Chinese voice is installed, it falls back to the default voice reading Chinese, which may sound unnatural. Check **Windows Settings → Time & Language → Language & region** that "中文（繁體）" and its speech are installed, or use "Mute (text bubble only)" mode.
- **macOS**: uses built-in `say` (voice list from the system, preferring Taiwan accent). If the voice sounds unnatural, download the "Chinese (Taiwan)" voice in **System Settings → Accessibility → Spoken Content → System Voice → Manage Voices**.

**BlueMagpie-TTS (Taiwan accent)** is an optional macOS speech engine (~8 GB, one-time setup script — see Developer section); if not installed, CatMaster falls back to the system voice. Kokoro is another optional engine.
</details>

<a id="privacy"></a>
<details>
<summary><b>Are my cat photos, chats and API key uploaded anywhere?</b></summary>

- **Cat photos**: decoded and analyzed for coat colors and features only on your own computer, never uploaded to CatMaster or any third party.
- **Character settings, collection, chat memory**: stored in your local user folder, never synced to the cloud.
- **API key**: stored only in local settings; local Ollama needs no key at all.
- **Voice**: rendered with built-in system speech (macOS `say`, Windows System.Speech); photos and text are not sent out by voice features. The optional BlueMagpie-TTS also runs locally.
- **Exception**: only the **cloud LLM** you configure yourself (OpenAI, xAI, OpenRouter or a custom endpoint) receives the chat text you send; with Ollama everything stays on your computer.
- **Uninstall**: remove CatMaster from Settings → Apps, or delete the portable `.exe`. Existing cat settings and collection remain in your user folder and are not deleted by the installer.
</details>

---

## For developers

### Run from source (macOS and Windows)

Requirements: Node.js **22.12+**, npm, and a desktop that can run Electron (developed on macOS Apple Silicon; Windows uses a cross-platform build of the same code).

```bash
cd mvp/app
npm ci
npm run desktop            # builds with Vite when needed, then launches Electron
npm run desktop:rebuild    # force a frontend rebuild, then launch
```

Other scripts:

```bash
npm run build          # build only the frontend into mvp/app/dist
npm run desktop:dev    # open directly in Electron (build first)
npm run desktop:build  # build, then open Electron
npm run pack           # package an unpacked directory for the current platform into mvp/app/release
npm run dist:mac       # build Apple Silicon DMG on macOS (CatMaster-<version>-macOS-arm64.dmg)
npm run dist:win       # build NSIS installer + portable on Windows (output to mvp/app/release)
```

### Packaging and releases (macOS / Windows)

- Configuration lives in the `build` field of [`mvp/app/package.json`](mvp/app/package.json) (electron-builder). Both platforms ship only `dist/`, `electron/`, `package.json` and production dependencies — source, backups and local files never enter the installer.
  - **Windows**: `CatMaster-Setup-<version>.exe` (NSIS installer) and `CatMaster-Portable-<version>.exe` (single-file portable).
  - **macOS**: `CatMaster-<version>-macOS-arm64.dmg` (Apple Silicon; contains `CatMaster.app` and an Applications shortcut).
- The macOS build is signed by electron-builder with **LiteSpring's Developer ID Application certificate** and Hardened Runtime enabled; the certificate and private key live only in the signing machine's keychain and never enter the repo. Entitlements keep only what is needed (`allow-jit`, `allow-unsigned-executable-memory`, microphone `device.audio-input`; see [`build/entitlements.mac.plist`](mvp/app/build/entitlements.mac.plist) and [`build/entitlements.mac.inherit.plist`](mvp/app/build/entitlements.mac.inherit.plist)). The ad-hoc `disable-library-validation` entitlement used before v1.21.1 has been removed. After signing, [`tools/afterSign.cjs`](mvp/app/tools/afterSign.cjs) checks the Developer ID chain, Hardened Runtime and entitlements, and actually loads the Electron Framework once with `ELECTRON_RUN_AS_NODE=1` as a launch gate — the build fails if anything is off.
- Notarization and packaging use [`tools/release-mac.sh`](mvp/app/tools/release-mac.sh) (`npm run release:mac`): Developer ID sign → `notarytool submit --wait` + `stapler staple` the `.app` → zip the stapled app into `CatMaster-<version>-macOS-arm64.zip` and write `latest-mac.yml` (`tools/make-update-yml.mjs`, with SHA-512 and size) → build the DMG from the stapled app → notarize and staple the DMG → verify (`codesign`, `spctl`, `stapler validate`, quarantine simulation, re-verify the extracted update zip, cross-check `latest-mac.yml`, headless launch gate) → write `SHA256SUMS-macOS.txt`. Notarization uses an App Store Connect API key passed via the `APPLE_API_KEY` (`.p8` path), `APPLE_API_KEY_ID` and `APPLE_API_ISSUER` environment variables — never committed.
- Auto-update uses [`electron-updater`](https://github.com/electron-userland/electron-builder) (MIT) with the GitHub provider configured in `build.publish` of `package.json`. The macOS channel is `latest-mac.yml` + the signed and notarized zip; the Windows installer channel is `latest.yml` + `CatMaster-Setup-<version>.exe` (generated with `node mvp/app/tools/make-update-yml.mjs win <Setup.exe> <version> --out <dir>` and uploaded to the same Release by LiteSpring once the Windows build finishes).
- Automation:
  - [`.github/workflows/build-windows.yml`](.github/workflows/build-windows.yml): on `v*` tag pushes, builds both `.exe` files on `windows-latest`, writes `SHA256SUMS.txt`, creates/updates the GitHub Release and uploads them; `workflow_dispatch` accepts `release_tag` (e.g. `v1.20.0`) to attach to an existing Release, or runs without a tag to upload Actions artifacts only. The Windows auto-update channel `latest.yml` is generated afterwards by LiteSpring with `tools/make-update-yml.mjs` and uploaded to the same Release.
  - macOS is currently built, notarized and uploaded (DMG, `CatMaster-<version>-macOS-arm64.zip`, `latest-mac.yml` and `SHA256SUMS-macOS.txt`) by LiteSpring on its own Mac with `npm run release:mac` (the Developer ID certificate and notarization key stay in the signing machine's keychain / environment, never in the repo, and are not yet in GitHub Actions).
- Windows has no code signing configured yet (`CSC_IDENTITY_AUTO_DISCOVERY=false` in the workflow); a signing step can be added once a certificate is available, and the SmartScreen note in this README can then be removed.

### Project layout

```
.
├── .github/workflows/    # GitHub Actions: Windows installer build and Release upload
├── assets/readme/        # README screenshots, download buttons, social preview
└── mvp/
    ├── app/              # Electron desktop app
    │   ├── build/        # App icons and packaging resources
    │   ├── electron/     # Main process, preload, LLM / TTS / STT / pipeline bridges
    │   ├── src/          # Renderer: WebGPU pipeline, character, coat analysis, outfits, motions, memory
    │   │   ├── oss/      # aaaRenderer, catPhotoAnalyzer, hairStrands, voiceInput…
    │   │   ├── lipsync/  # Lip-sync engines and feature data
    │   │   └── motion/   # Motion playback and retargeting
    │   ├── public/assets/# HDRI, PBR textures, VRM / VRMA models
    │   ├── assets/motions/# Generic humanoid motion clips
    │   └── tools/        # Texture/motion/voice calibration tools, optional setup scripts, macOS signing/notarization (afterSign.cjs, release-mac.sh)
    └── tools/            # Procedural PBR texture generator
```

### Optional components (not bundled with installers)

- **Local free AI (MLX)**: macOS Apple Silicon only, using `mlx_vlm.server` with `Qwen3-VL-8B-Instruct-4bit`; source in `mvp/app/electron/local_llm.cjs`. Requires the Python environment at `~/CatMaster-3d/pipeline/cat2anime/.venv` (or `CATMASTER_LLM_PY`), and you can switch models with `CATMASTER_LLM_MODEL`. On Windows, use Ollama.
- **Default voice (BlueMagpie-TTS)**: run `bash mvp/app/tools/setup-bluemagpie.sh` once to install into `~/CatMaster-3d/` (~8 GB of models, not distributed in this repository; macOS Apple Silicon / Python 3.10–3.12). When absent, CatMaster falls back to Kokoro or the built-in system voice; refresh with "↻ Refresh voice list" in voice settings, and add custom voices with `tools/bluemagpie_add_voice.py`. BlueMagpie-TTS code and weights are Apache-2.0; the speaker vectors in its official `checkpoints/` are research-only and are neither downloaded nor used by this app — the four default voice vectors are original (extracted from Kokoro-synthesized speech).
- **Voice input (STT)**: install `whisper-cli` and the model `ggml-large-v3-turbo-q5_0.bin` separately; override paths with `CATMASTER_STT_BIN` and `CATMASTER_STT_MODEL`. Text chat works fine without it.
- **Full photo → 3D generation pipeline**: `electron/pipeline.cjs` calls an external `run_pipeline.py` and local Python environment (default `~/CatMaster-3d/`) and needs large models and tools such as BiRefNet, TripoSG and Blender, which are not distributed in this repository or the installers.

## Assets and third-party licenses

This repository includes the following third-party assets, each distributed under its original license:

| Asset | Source | License |
|---|---|---|
| `public/assets/hdri/` | [Poly Haven — Studio Small 08](https://polyhaven.com/a/studio_small_08) | CC0 1.0 |
| `assets/motions/`, motion conversion tools | [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app) | CC0 1.0 (assets) / MIT (tools) |
| `src/lipsync/` algorithms and feature data | [uLipSync](https://github.com/hecomi/uLipSync), [wLipSync](https://github.com/mrxz/wLipSync) | MIT |
| VRM character models | VRoid Studio sample models (Sendagaya Shino etc.), processed by CatMaster | CC0 1.0 |
| PBR textures, motion data | Original CatMaster work (procedural, e.g. `mvp/tools/gen_pbr_textures.mjs`) | Apache-2.0 |
| Default voice speaker vectors (`electron/voices/bluemagpie/*.pt`) | Original CatMaster work (speaker vectors extracted from Kokoro-82M synthesized speech) | Apache-2.0 |

Full third-party URLs, copyright notices and license texts are in `THIRD_PARTY_NOTICES.md` and `LICENSE.txt` in each directory.

Original code and assets are under **Apache License 2.0** (full text in [`LICENSE`](./LICENSE), copyright and third-party attributions in [`NOTICE`](./NOTICE)): free to use, modify and redistribute (including commercially) under its terms, keeping the license and NOTICE with any distribution. Third-party assets and components keep their own licenses (mostly CC0 1.0 or MIT) — see the table above and the per-directory `THIRD_PARTY_NOTICES.md` / `LICENSE.txt`. Apache-2.0 does not grant trademark rights to the CatMaster / LiteSpring names (fair description of origin excepted).

## Acknowledgements

- [Three.js](https://threejs.org/), [@pixiv/three-vrm](https://github.com/pixiv/three-vrm), [wLipSync](https://github.com/mrxz/wLipSync), [whisper.cpp](https://github.com/ggml-org/whisper.cpp), [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app), [Poly Haven](https://polyhaven.com/), [BlueMagpie-TTS](https://github.com/OpenFormosa/BlueMagpie-TTS)
