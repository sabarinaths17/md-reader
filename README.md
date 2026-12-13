# MD Reader

A free, open-source Windows app for reading and editing Markdown and HTML files, and viewing PDFs. Double-click a file and it opens with its folder beside it.

## Download

[Download the latest Windows installer](https://github.com/sabarinaths17/md-reader/releases/latest) and run it.

The installer is not code-signed, so Windows SmartScreen warns on first install: choose "More info", then "Run anyway".

## Features

- Edit, Split and Preview modes
- Read-only PDF viewing
- Tabs, file sidebar, find in document
- Page view, focus mode, zoom, adjustable preview width
- Smart list editing
- Dark and light themes

## Run it

Needs [Node.js](https://nodejs.org).

```bash
npm install
npm run dev      # run the app
npm run build    # make the Windows installer in release/
```

## Stack

Electron, React, Vite, CodeMirror 6, marked.

## License

[MIT](LICENSE), for the app only. The material in `reels/` is not covered by it.
