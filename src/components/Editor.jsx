import { useMemo, useRef, useEffect } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { html } from '@codemirror/lang-html'
import { EditorView, keymap, placeholder } from '@codemirror/view'

// ── List-aware keybindings ────────────────────────────────────────────────────

const LIST_RE = /^(\s*)([-*+]|\d+\.)\s+(\[[ xX]\]\s+)?/

function listContinueEnter({ state, dispatch }) {
  const { from, to, empty } = state.selection.main
  if (!empty) return false
  const line = state.doc.lineAt(from)
  const m = line.text.match(LIST_RE)
  if (!m) return false
  const prefixLen = m[0].length
  const cursorInLine = from - line.from
  if (cursorInLine < prefixLen) return false           // cursor inside marker

  const indent = m[1], marker = m[2], checkbox = m[3]
  const beforeCursor = line.text.slice(prefixLen, cursorInLine)
  const afterCursor  = line.text.slice(cursorInLine)

  // Empty list item → exit list (remove marker, plain newline)
  if (!beforeCursor.trim() && !afterCursor.trim()) {
    dispatch(state.update({
      changes: { from: line.from, to: line.to, insert: '' },
      selection: { anchor: line.from },
      userEvent: 'input',
    }))
    return true
  }

  const isNumbered = /^\d+\.$/.test(marker)
  const nextMarker = isNumbered ? `${parseInt(marker, 10) + 1}.` : marker
  const insert = `\n${indent}${nextMarker} ${checkbox ? '[ ] ' : ''}`
  dispatch(state.update({
    changes: { from, to, insert },
    selection: { anchor: from + insert.length },
    userEvent: 'input',
  }))
  return true
}

function listIndentTab({ state, dispatch }) {
  const { from, empty } = state.selection.main
  if (!empty) return false
  const line = state.doc.lineAt(from)
  if (!LIST_RE.test(line.text)) return false
  dispatch(state.update({
    changes: { from: line.from, insert: '  ' },
    selection: { anchor: from + 2 },
    userEvent: 'input',
  }))
  return true
}

function listDedentTab({ state, dispatch }) {
  const { from, empty } = state.selection.main
  if (!empty) return false
  const line = state.doc.lineAt(from)
  if (!LIST_RE.test(line.text)) return false
  const leading = line.text.match(/^ */)[0].length
  if (!leading) return false
  const remove = Math.min(2, leading)
  dispatch(state.update({
    changes: { from: line.from, to: line.from + remove, insert: '' },
    selection: { anchor: Math.max(line.from, from - remove) },
    userEvent: 'input',
  }))
  return true
}

const listKeymap = keymap.of([
  { key: 'Enter',     run: listContinueEnter },
  { key: 'Tab',       run: listIndentTab },
  { key: 'Shift-Tab', run: listDedentTab },
])

// Layout/structure — theme-neutral
const layoutTheme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'transparent' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { overflow: 'auto', padding: '0 32px' },
  '.cm-content': { maxWidth: '720px', margin: '0 auto', padding: '28px 0' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent' },
  '.cm-lineNumbers .cm-gutterElement': { minWidth: '2.4em' },
  '.cm-line': { lineHeight: '1.75', fontFamily: 'inherit' },
  '.cm-gutters': { border: 'none', paddingRight: '8px' },
})

function accentTheme(isDark) {
  const accent = isDark ? '#7c6aff' : '#6355d8'
  const gutterColor = isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.22)'
  return EditorView.theme(
    {
      '.cm-content': { caretColor: accent },
      '.cm-cursor': { borderLeftColor: accent, borderLeftWidth: '2px' },
      '.cm-activeLine': { backgroundColor: isDark ? 'rgba(124,106,255,0.04)' : 'rgba(99,85,216,0.04)' },
      '.cm-gutters': { color: gutterColor, backgroundColor: 'transparent' },
      '.cm-selectionBackground, .cm-focused .cm-selectionBackground': {
        backgroundColor: isDark ? 'rgba(124,106,255,0.2) !important' : 'rgba(99,85,216,0.15) !important',
      },
      '.cm-searchMatch': { backgroundColor: isDark ? 'rgba(124,106,255,0.25)' : 'rgba(99,85,216,0.2)', borderRadius: '2px' },
      '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: isDark ? 'rgba(124,106,255,0.5)' : 'rgba(99,85,216,0.4)' },
    },
    { dark: isDark }
  )
}

const baseExtensions = [EditorView.lineWrapping, layoutTheme]

const placeholderExt = placeholder('Start writing…')

export default function Editor({ value, onChange, theme = 'dark', fileType = 'markdown', zoom = 100, findMatches, findCurrentIdx }) {
  const isDark = theme === 'dark'
  const langExt = fileType === 'html' ? html() : markdown()
  const fontSizeExt = useMemo(() => EditorView.theme({
    '.cm-line': { fontSize: `${Math.round(14 * zoom / 100)}px` },
    '.cm-lineNumbers .cm-gutterElement': { fontSize: `${Math.round(12 * zoom / 100)}px` },
  }), [zoom])

  const viewRef = useRef(null)

  useEffect(() => {
    if (!viewRef.current || !findMatches?.length) return
    const match = findMatches[findCurrentIdx]
    if (!match) return
    viewRef.current.dispatch({
      selection: { anchor: match.from, head: match.to },
      effects: EditorView.scrollIntoView(match.from, { y: 'center' }),
    })
  }, [findCurrentIdx, findMatches])

  return (
    <CodeMirror
      value={value}
      onChange={onChange}
      height="100%"
      theme={theme}
      extensions={[listKeymap, langExt, placeholderExt, ...baseExtensions, fontSizeExt, accentTheme(isDark)]}
      basicSetup={{
        lineNumbers: true,
        highlightActiveLine: true,
        foldGutter: false,
        autocompletion: false,
        bracketMatching: true,
        closeBrackets: false,
        searchKeymap: false,
        highlightSelectionMatches: false,
      }}
      onCreateEditor={(view) => { viewRef.current = view }}
      style={{ height: '100%', fontFamily: "'Cascadia Code', 'Fira Code', 'Consolas', monospace" }}
    />
  )
}
