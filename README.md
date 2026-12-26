# CBT Exam Simulator

An offline-capable, production-ready Computer-Based Test (CBT) practice simulator for **GATE Electrical Engineering (EE)**, **CAT**, and custom competitive examinations.

## Quick Start on Localhost

1. Double-click `start-localhost.bat`, **or** run in a terminal:
   ```powershell
   npm install --ignore-scripts
   npm run dev -- --port 5173
   ```
2. Open **http://localhost:5173** in Chrome, Edge, or Firefox.

> **Workspace PYQ Shortcut (Localhost):** When running locally, open **Upload PYQs** to browse and extract any PDF directly from `CATPYQ/` and `GATEPYQ/`, or drag-and-drop any PDF file from your computer.

## Deploying to Netlify / Static Hosting

`netlify.toml` is already configured (`npm run build` → `dist/`):
- Connect the repository to Netlify (or drag-and-drop the `dist/` folder after running `npm run build`).
- All PDF extraction (via PDF.js + Tesseract.js OCR), question editing, IndexedDB persistence, CBT exam simulation, and analytics run 100% client-side in the browser.

## Testing & Verification

```powershell
npm test
npm run build
```
