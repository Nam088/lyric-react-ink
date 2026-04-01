# 🎤 Lyric Karaoke Console (React Ink)
**by Nam088**

A premium, localized Karaoke interface for your terminal. Built with **React**, **Ink**, and **ffmpeg-static**, it brings a high-fidelity karaoke experience to the command line.

![Karaoke CLI](./images/banner_wide.png)

## ✨ Features

-   **⚡ Real-time Synchronization**: Character-level karaoke fill with high-precision timing.
-   **🌊 Smooth Scrolling**: Powered by `easeInOutQuad` easing for buttery-smooth line transitions.
-   **🎹 Automatic Gap Detection**: Detects instrumental breaks and shows animated musical notes.
-   **📻 News-style Ticker**: Scrolling song title display for a professional broadcast feel.
-   **🛠 Unified Action Bar**: Clean progress timeline and playback status in a dedicated bottom footer.
-   **🔍 Intelligent Audio Resolution**: Automatic detection of MP3 files, handling Unicode/accent issues on macOS seamlessly.
-   **🎨 Fully Customizable**: All colors, timings, and symbols are centralized in `src/constants.ts`.

## 🚀 Quick Start

Ensure you have **Node.js (>=18)** installed.

1.  **Install dependencies**:
    ```bash
    npm install
    # or if you use bun
    bun install
    ```

2.  **Prepare your data**:
    -   Place your audio file in the `data/` folder.
    -   Place your synchronized lyrics JSON (`lr.json`) in the `data/` folder.
    -   Update `SONG_NAME` in `src/constants.ts` to match your song (fuzzy matching supported).

3.  **Build and Run**:
    ```bash
    npm run build
    npm start
    ```

## 🎮 Keybindings

| Key | Action |
| :--- | :--- |
| `[Space]` | **Play / Pause** toggle. |
| `[←]` | **Rewind** 5 seconds. |
| `[→]` | **Fast-forward** 5 seconds. |
| `[Q]` / `[Esc]` | **Quit** the application. |

## ⚙️ Customization

You can easily tweak the UI and behavior by editing `src/constants.ts`:

-   **Colors**: Change hex codes for lyrics (past/future/hitting).
-   **Timings**: Adjust scroll speeds, blink intervals, and gap thresholds.
-   **Symbols**: Use different characters for the progress bar or music notes.

## 🛠 Tech Stack

-   **React 19**: Modern component architecture.
-   **Ink 6**: Terminal rendering engine.
-   **ffmpeg-static**: Bundled cross-platform audio playback (no system installs required).
-   **Tsup**: Fast TypeScript bundling.
-   **Bun**: Fast execution (optional).

---

Made with ❤️ by **Nam088** and terminal-rich aesthetics.
