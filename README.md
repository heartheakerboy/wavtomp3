# WAV to MP3 Converter – Production Web Application

A free, lightweight, privacy-first, SEO-optimized online WAV to MP3 audio converter built with **Astro.js**, **React 19**, **Tailwind CSS v4**, and **TypeScript**.

The entire audio conversion process executes **100% locally in the user's web browser** using isolated Web Workers and Web Audio APIs. Audio files never leave the user's device and are never uploaded to any external server.

---

## Key Features

- **100% Client-Side Privacy:** No file uploads, no remote backend processing, no cloud storage, zero tracking of user audio content or file names.
- **Genuine LAME MP3 Encoding:** Utilizes `@breezystack/lamejs` in background Web Workers for genuine MPEG-1/2 Audio Layer III encoding with authentic MPEG frame synchronization.
- **Bitrate Options:** Constant Bitrate (CBR) selection:
  - **128 kbps:** Smaller file size (optimized for voice memos and audiobooks).
  - **192 kbps (Default):** Balanced near-CD quality with 86% size reduction.
  - **256 kbps:** Premium fidelity for high-resolution audio.
  - **320 kbps:** Maximum possible MP3 resolution for DJ sets and studio archives.
- **Comprehensive WAV Bit-Depth Support:**
  - 8-bit unsigned PCM
  - 16-bit signed integer PCM
  - 24-bit studio packed integer PCM
  - 32-bit signed integer PCM & 32-bit IEEE float PCM
  - `WAVE_FORMAT_EXTENSIBLE` (0xFFFE)
  - Non-standard & high-res sample rates resampled via high-performance linear interpolation (e.g., 96 kHz, 88.2 kHz, 192 kHz to standard MPEG rates).
- **Batch Processing & Concurrency Limiter:**
  - Up to 10 files per batch, up to 100 MB per file.
  - Worker pool capped at 2 concurrent threads to prevent device memory exhaustion on mobile or low-end devices.
  - Real conversion progress tracking (0% to 100%).
- **Interactive Audio Preview:**
  - In-browser playback preview with scrubber controls for original WAV and converted MP3.
  - Side-by-side comparison.
- **ZIP Download:** Direct packaging of converted MP3 files into a `.zip` archive via JSZip.
- **Light & Dark Theme:** Responsive, modern design with zero layout shift (CLS < 0.01) and system theme detection.
- **Full SEO & Schema.org Architecture:**
  - Complete semantic hierarchy (single H1 per page).
  - `WebApplication`, `SoftwareApplication`, `Organization`, `FAQPage`, `HowTo`, and `Article` JSON-LD schemas.
  - XML Sitemap (`/sitemap-index.xml`) and `robots.txt`.
  - Canonical tags, Open Graph, and Twitter Cards across all 12 pages.

---

## Project Structure

```
wav-to-mp3/
├── public/
│   ├── _headers                  # Cloudflare Pages CSP & asset cache control
│   ├── favicon.svg               # Vector brand icon
│   └── robots.txt                # Search engine crawler directives
├── src/
│   ├── components/
│   │   ├── AudioFileList.tsx     # Selected audio file cards with specs & status
│   │   ├── AudioPreview.tsx      # Waveform playback preview player
│   │   ├── AudioUploader.tsx     # Drag-and-drop zone with format validation
│   │   ├── BitrateSelector.tsx   # 128 / 192 / 256 / 320 kbps bitrate controls
│   │   ├── ConversionProgress.tsx# Overall batch progress indicator
│   │   ├── ConverterApp.tsx      # Main application state & worker scheduler
│   │   ├── DownloadManager.tsx   # Convert all / ZIP download / Clear memory
│   │   ├── Footer.tsx            # Semantic footer with navigation & licenses
│   │   ├── Header.tsx            # Header with logo, navigation & theme toggle
│   │   └── ThemeToggle.tsx       # Dark/Light mode toggle with persistence
│   ├── layouts/
│   │   └── BaseLayout.astro      # Master layout with SEO meta & schema
│   ├── lib/
│   │   ├── audio-validator.ts    # File size, magic bytes & WAV chunk validator
│   │   ├── file-utils.ts         # Byte formatting, duration & download helpers
│   │   ├── mp3-encoder.ts        # Chunked LAME PCM encoding engine
│   │   ├── wav-decoder.ts        # Binary RIFF/WAVE parser & sample resampler
│   │   └── zip-handler.ts        # JSZip archive creation
│   ├── pages/
│   │   ├── contact.astro         # Contact and bug reporting page
│   │   ├── faq.astro             # Dedicated FAQ with schema
│   │   ├── how-to-convert-wav-to-mp3.astro # Step-by-step tutorial
│   │   ├── index.astro           # Homepage with above-the-fold converter
│   │   ├── mp3-bitrate-guide.astro # Technical bitrate analysis
│   │   ├── privacy-policy.astro  # Client-side privacy statement
│   │   ├── terms.astro           # Terms of service
│   │   ├── wav-to-mp3-android.astro# Android mobile conversion guide
│   │   ├── wav-to-mp3-iphone.astro # iOS Safari conversion guide
│   │   ├── wav-to-mp3-mac.astro    # macOS conversion guide
│   │   ├── wav-to-mp3-windows.astro# Windows 11/10 conversion guide
│   │   └── wav-vs-mp3.astro      # Deep technical comparison
│   ├── styles/
│   │   └── global.css            # Tailwind CSS v4 styling & theme tokens
│   ├── types/
│   │   └── converter.ts          # Shared TypeScript state definitions
│   └── workers/
│       └── audio-converter.worker.ts # Off-thread Web Worker audio encoder
├── test/
│   └── verify-comprehensive.js   # 18-point audio verification test suite
├── astro.config.mjs
├── package.json
├── tsconfig.json
└── README.md
```

---

## Getting Started

### Prerequisites

- Node.js 22.0.0 or higher
- npm 10.0.0 or higher

### Installation

```bash
# Clone the repository and navigate into the project directory
git clone https://github.com/your-username/wav-to-mp3.git
cd wav-to-mp3

# Install dependencies
npm install
```

### Development Server

Start the local Astro development server:

```bash
npm run dev
```

Visit `http://localhost:4321` in your browser.

### Running Audio Engine Verification Tests

Run the complete 18-point audio validation suite:

```bash
npm test
```

This verifies 8-bit, 16-bit, 24-bit, 32-bit float/integer PCM, mono/stereo preservation, linear resampling, all 4 bitrates, JSZip bundling, corrupted file handling, and MP3 synchronization frame headers.

### Production Build

Build the static production bundle:

```bash
npm run build
```

Preview the static production build locally:

```bash
npm run preview
```

---

## Cloudflare Pages Deployment

This project outputs a 100% static site (`dist/`) requiring zero server functions or server-side runtimes.

### Deploying via Cloudflare Dashboard

1. Log into the [Cloudflare Dashboard](https://dash.cloudflare.com/) and go to **Workers & Pages**.
2. Select **Create application** &gt; **Pages** &gt; **Connect to Git**.
3. Select your repository.
4. Set build settings:
   - **Framework preset:** `Astro`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Node.js version (Environment variable):** `NODE_VERSION = 22.15.0`
5. Click **Save and Deploy**.

### Deploying via Cloudflare Wrangler CLI

```bash
npx wrangler pages deploy dist --project-name wav-to-mp3
```

---

## Audio Encoder & License Information

The MP3 encoding functionality is provided by [`@breezystack/lamejs`](https://github.com/shijinyu/lamejs), an actively maintained, zero-dependency modern port of the LAME MP3 audio encoding engine.

- **License:** GNU Lesser General Public License v3.0 (LGPL-3.0).
- **Compliance:** Under the terms of the LGPL-3.0, the LAME library is dynamically loaded as an ES module within an isolated Web Worker. The source code of this application and instructions for compiling/linking are publicly documented and unencumbered.
- **Attribution:** LAME (LAME Ain't an MP3 Encoder) by the LAME Development Team.

---

## Browser Compatibility

- **Google Chrome / Chromium:** v80+ (Desktop & Android)
- **Mozilla Firefox:** v78+ (Desktop & Android)
- **Apple Safari:** v14+ (macOS, iOS, iPadOS)
- **Microsoft Edge:** v80+ (Windows & macOS)

Requires modern HTML5 Web Workers, Web Audio API, and TypedArrays (`Int16Array`, `DataView`, `ArrayBuffer`).
