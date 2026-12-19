# MD Reader

A Windows desktop app for reading and editing Markdown and HTML files, with read-only PDF viewing. Built with Electron + React + Vite. Android/Capacitor build scaffold is also present in the same repo.

## Stack

- **Electron 32** — native Windows app shell, frameless window with custom title bar
- **React 18 + Vite 5** — renderer process (loads from localhost:5173 in dev)
- **CodeMirror 6** (`@uiw/react-codemirror`) — markdown editor
- **marked** — markdown → HTML rendering in preview pane
- **`@codemirror/lang-html`** — HTML syntax highlighting in editor
- **`@codemirror/state`** — (transitive dep, not imported directly)
- **Chromium built-in PDF viewer** — PDFs render via `<iframe src="file:///...">`, no extra library needed
- **Capacitor 6** (Android scaffold only) — `@capacitor/filesystem` + `@capawesome/capacitor-file-picker`; not installed by default, see Android section

Free and open source (MIT, see `LICENSE`); public repo `sabarinaths17/md-reader`.

## Project structure

```
electron/
  main.js      — main process: window creation, IPC handlers (file system, window controls, fullscreen,
                 process.argv file-open on launch), single-instance lock
  preload.js   — context bridge: exposes window.electronAPI to renderer
src/
  platform.js  — unified file API: routes every call to window.electronAPI (Electron) or Capacitor
                 plugins (Android); isElectron / isAndroid baked in at build time via VITE_PLATFORM
  App.jsx      — root component: tabs, activeTabId, mode, theme, zoom, previewWidth, pageView,
                 focusMode, focusSidebarOpen, findOpen, findQuery, findCurrentIdx; all view state
                 persisted to localStorage (except focus/find); keyboard shortcuts: Ctrl+S, Ctrl+W,
                 F11, Ctrl+=/−/0 (zoom), Ctrl+Tab (next tab), Ctrl+Shift+Esc (prev tab),
                 Ctrl+F (find), Esc (close find / exit focus mode)
  index.css    — all styles; CSS variables for dark/light theme on :root / [data-theme="light"]
  components/
    TitleBar.jsx  — custom frameless title bar with min/max/close (Electron only, not rendered on Android)
    TabBar.jsx    — horizontal tab strip; each tab shows filename, dirty dot, close button; hidden when no tabs open
    Sidebar.jsx   — desktop: file tree, rename (inline), delete (trash), new file, refresh
                    Android: "My Files" header with import/new/refresh buttons, lists app Documents directory
    FindBar.jsx   — find-in-document bar; props: query, onChange, total, current, onNext, onPrev, onClose
                    Enter = next, Shift+Enter = prev, Esc = close
    Editor.jsx    — CodeMirror wrapper; props: value, onChange, theme, fileType, zoom, findMatches, findCurrentIdx
                    list-aware keymap: Enter continues lists/checkboxes, Tab/Shift-Tab
                    indent/dedent list items; fontSizeExt scales base 14px by zoom%; placeholder shown
                    when editor is empty; onCreateEditor stores EditorView ref; useEffect on
                    findCurrentIdx dispatches selection + scroll to current match
    Preview.jsx   — marked renderer for .md; sandboxed iframe srcdoc for .html
                    props: content, fileType, zoom, previewWidth, pageView, findQuery, findCurrentIdx
                    pageView=true: splits at <hr> and renders each section as a .preview-page card
                    highlightMatches() injects <mark class="search-highlight/search-current"> tags
                    (skips HTML tags to avoid corrupting markup); scrolls to .search-current on change
capacitor.config.json — Capacitor project config (appId, webDir: dist)
```

## Dev

```bash
npm run dev          # starts Vite + Electron concurrently
npm run build        # builds renderer then packages .exe installer to release/
npm run build:android  # builds for Android (requires android packages — see below)
npm run android:open   # opens Android Studio after build:android
```

Electron binary was manually extracted from the npm cache — `node_modules/electron/path.txt` must contain `electron.exe` (no BOM, no path prefix).

## Features

- Dark / light theme toggle (sun/moon icon in toolbar), persisted to `localStorage`
- Edit / Split / Preview mode toggle
- Multi-tab support: opening a file opens it in a new tab; clicking an already-open file switches to its tab; tabs show dirty state; Ctrl+W closes the active tab; a `+` button at the end of the tab bar opens another file when tabs are already open
- **New File**: toolbar "New" button and empty-state button create a blank unsaved tab; Ctrl+S / Save opens a Save dialog to pick name + location (extension decides file type); editor shows placeholder text when empty
- Ctrl+S save, F11 fullscreen (desktop only)
- Sidebar: open folder, new file, rename (right-click → inline input), move to trash
- **Default app / double-click**: when Windows launches the app with a `.md` file, the file and its containing folder are opened automatically; single-instance lock prevents duplicate windows
- Supports `.md`, `.markdown`, `.txt`, `.html`, `.htm` files
- HTML files: CodeMirror uses `lang-html` in editor; preview renders in sandboxed iframe; link interceptor sends external URLs via `postMessage` → `platform.openExternal`
- `fileType` is derived from the file extension in `App.jsx` and passed as a prop to Editor and Preview (`'html'`, `'pdf'`, or `'markdown'`)
- **PDF files (v2.1.1):** open read-only via Chromium's built-in PDF viewer (`<iframe src="file:///...">`); no editor, no save button (Ctrl+S is ignored: a PDF tab holds its path as content); needs `plugins: true` in `webPreferences`; `.pdf` added to electron-builder fileAssociations

### Zoom (v2.1)
- Ctrl+= / Ctrl+− / Ctrl+0 — zoom in/out/reset; also toolbar buttons (−, %, +); clicking % resets
- Range 70–200%, step 10%, default 100%; persisted to `localStorage`
- Editor: `fontSizeExt` (useMemo on zoom) scales base 14px; line numbers scale with base 12px
- Preview: inline `fontSize` style scales base 15px; HTML iframe uses CSS `zoom` property

### Smart list editing (v2.1)
List keybindings are prepended first in the extensions array so they fire before CodeMirror defaults.
- **Enter** on a list line (`-`, `*`, `+`, `1.`, `- [ ]`, `- [x]`): inserts a new item with the same marker (numbered lists auto-increment; checkboxes always start unchecked); pressing Enter on an empty list item exits the list
- **Tab** on a list line: indents by 2 spaces (creates sub-bullet/sub-task)
- **Shift-Tab** on a list line: dedents by up to 2 spaces

### Tab switching (v2.1)
- Ctrl+Tab — next tab (cycles)
- Ctrl+Shift+Esc — previous tab (cycles)

### Preview width slider (v2.1)
- Range input 400–1440px in the toolbar; shown in Split and Preview modes
- At 1440 displays as ↔ (effectively full width); persisted to `localStorage`
- Controls `max-width` of `.preview-content` and `.preview-page` cards

### Page view (v2.1)
- "Page" toggle button in toolbar; persisted to `localStorage`
- Shows one page at a time, centered in the preview pane on a muted surround background (`--page-surround`, `--page-card`, `--page-shadow`)
- `---` in Markdown becomes a page break; without `---` the whole content is one page
- Navigate: ← / → arrow buttons in the bottom bar, or keyboard ArrowLeft / ArrowRight (ArrowUp / ArrowDown also work; arrows are ignored when the editor has focus)
- Bottom bar: `← N / total →` counter + progress bar showing position through the document
- Width slider controls the card's `max-width`; card min-height fills the scroll area

### Focus mode (v2.1)
- Four-corner arrows icon button in toolbar; Esc exits
- Hides titlebar, toolbar, tab bar, sidebar — content fills the entire window
- Hover to reveal semi-transparent overlay buttons:
  - Left edge (☰): opens the file sidebar as a floating overlay; click outside to dismiss
  - Top-right (×): exits focus mode
- Focus sidebar is a full instance of `<Sidebar>` positioned fixed at z-index 900

### Find in document (v2.1.6)
- **Ctrl+F** — opens `<FindBar>` between the tab bar and content area; disabled for PDF tabs
- **Enter / ↓** next match, **Shift+Enter / ↑** previous match, **Esc / ×** close
- Match counter shows `N / total`; "No results" when query has no hits
- Match positions computed in App.jsx from raw `activeTab.content` (regex, case-insensitive)
- Editor: current match is selected + scrolled into view via CodeMirror's imperative dispatch
  (`selection` + `EditorView.scrollIntoView`); CM's built-in `searchKeymap` is disabled to avoid conflict
- Preview: `highlightMatches()` wraps matches in `<mark>` tags (only in text nodes, not HTML tags);
  current match gets `.search-current` class and is scrolled into view
- Closing the bar clears the query; switching tabs resets match index to 0

### UI scaling (v2.1.5+)
- `UI_SCALE` in `electron/main.js` sets the page zoom: 1 (100%) since 2.1.10; 1.25 was too large for him
- Chromium remembers page zoom per file and it beats `zoomFactor` on the next launch, so `main.js` calls
  `setZoomFactor` on every load and removes the default menu (its Ctrl+- / Ctrl+0 zoomed the whole window)
- The toolbar wraps to more rows on narrow windows
- All toolbar SVG icons bumped from 13–15 px → 18–20 px; titlebar logo 14 px → 20 px
- Chrome heights: titlebar 50 px, tab bar 44 px, toolbar 56 px, sidebar header 50 px

## Platform abstraction (`src/platform.js`)

All file system calls go through `platform.js` — never call `window.electronAPI` directly from components.

- `isElectron` / `isAndroid` are set at Vite build time via `import.meta.env.VITE_PLATFORM`
- Capacitor dynamic imports use `/* @vite-ignore */` and are excluded via `rollupOptions.external` in the Electron build so the packages don't need to be installed
- Android file paths use the `@docs/` prefix (e.g. `@docs/notes.md`) which maps to Capacitor's `Directory.Documents`

## Android build

Capacitor packages are **not** in `dependencies` (to keep the Electron build clean). Before building for Android:

```bash
npm run android:install   # installs @capacitor/core, @capacitor/filesystem, etc.
npx cap add android       # one-time: creates the android/ project
npm run build:android     # vite build --mode android && npx cap sync
npm run android:open      # opens Android Studio to build the APK
```

The `--mode android` flag sets `VITE_PLATFORM=android` and switches Vite's `base` to `/` (Capacitor requires absolute paths; Electron requires `./`).

## Theming rules

All colors must use CSS variables — never hardcode a color outside of `:root` or `[data-theme="light"]`.

Variables defined in `:root` (dark defaults):
- `--bg`, `--sidebar-bg`, `--titlebar-bg`, `--toolbar-bg`
- `--border`, `--border-strong`
- `--text`, `--text-muted`, `--text-faint`
- `--accent`, `--accent-h`, `--accent-bg`, `--accent-bg-h`
- `--danger`, `--danger-bg`
- `--code-bg`, `--pre-bg`
- `--page-surround`, `--page-card`, `--page-shadow` — page view document background/card/shadow

`[data-theme="light"]` overrides all of the above. The `data-theme` attribute is set on `<html>` by App.jsx.

`Editor.jsx` receives `theme` prop and builds two `EditorView.theme()` instances — `layoutTheme` (theme-neutral sizing/padding) and `accentTheme(isDark)` (gutter color, cursor, selection). Font size is a third dynamic extension `fontSizeExt` (memoized on zoom).

Light-mode-only overrides are at the bottom of `index.css` and are kept minimal.

## Version

Current: **v2.1.12**

Releases: build the installer, then `gh release create v<version> "release/MD Reader Setup <version>.exe"`.

## Open bugs

None.

## Known quirks

- Windows "Open with" shows the exe's FileDescription, which electron-builder takes from `description` in `package.json`; keep it exactly `MD Reader`.
- The app icon is `build/icon.ico` (the Electron atom with transparent corners at every size); the stock default icon has a white backing at 16 px.

- The Vite CJS deprecation warning in the console is harmless — ignore it.
- The SmartScreen warning on first install is expected (app is unsigned). Click "More info" → "Run anyway".
- Electron binary requires manual extraction if `npm install` doesn't download it: extract the zip from `%LOCALAPPDATA%\electron\Cache\` into `node_modules\electron\dist\`, then write `electron.exe` (no BOM) into `node_modules\electron\path.txt`.
- Capacitor packages (`@capacitor/filesystem`, `@capawesome/capacitor-file-picker`) are not installed in the Electron dev environment. `vite.config.js` aliases them to `src/stubs/capacitor-stub.js` (null exports) for non-Android builds so the dev server and Rollup both skip resolution. If you see "Failed to resolve import @capacitor/..." errors, check that the `resolve.alias` block is present in `vite.config.js`.
- Ctrl+Shift+Esc (prev tab) may be captured by Windows (Task Manager) before Electron sees it. If it doesn't work, it can be remapped in App.jsx's `keydown` handler.

## Reels

Reel work lives in `reels/`, local only: it is git-ignored and must never be pushed to this public repo. Read `reels/basics.md` first, then `reels/02-md-reader/CLAUDE.md` for status and next steps.
