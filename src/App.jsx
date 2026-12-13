import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import TitleBar from './components/TitleBar.jsx'
import Sidebar from './components/Sidebar.jsx'
import TabBar from './components/TabBar.jsx'
import Editor from './components/Editor.jsx'
import Preview from './components/Preview.jsx'
import FindBar from './components/FindBar.jsx'
import {
  isAndroid, isElectron,
  openFile as platformOpenFile,
  openFolder as platformOpenFolder,
  readFile as platformReadFile,
  writeFile as platformWriteFile,
  readDirectory as platformReadDirectory,
  listAndroidFiles,
  createFile as platformCreateFile,
  renameFile as platformRenameFile,
  deleteFile as platformDeleteFile,
  windowControls,
} from './platform.js'

export default function App() {
  const [folder, setFolder] = useState(null)
  const [fileTree, setFileTree] = useState([])
  const [tabs, setTabs] = useState([])
  const [activeTabId, setActiveTabId] = useState(null)
  const [mode, setMode] = useState('split')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'dark')
  const [zoom, setZoom] = useState(() => {
    const saved = parseInt(localStorage.getItem('zoom'), 10)
    return (saved >= 70 && saved <= 200) ? saved : 100
  })
  const [previewWidth, setPreviewWidth] = useState(() => {
    const s = parseInt(localStorage.getItem('previewWidth'), 10)
    if (isNaN(s)) return 700
    if (s === 0) return 1440           // migrate old "full" value
    return Math.max(400, Math.min(1440, s))
  })
  const [pageView, setPageView] = useState(() => localStorage.getItem('pageView') === 'true')
  const [focusMode, setFocusMode] = useState(false)
  const [focusSidebarOpen, setFocusSidebarOpen] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findCurrentIdx, setFindCurrentIdx] = useState(0)

  const activeTab = tabs.find(t => t.id === activeTabId) ?? null

  const loadFolder = useCallback(async (folderPath) => {
    if (isAndroid) {
      const tree = await listAndroidFiles()
      setFolder('@android')
      setFileTree(tree)
    } else {
      const tree = await platformReadDirectory(folderPath)
      setFolder(folderPath)
      setFileTree(tree)
    }
  }, [])

  // On Android, populate the sidebar from the app's Documents directory on mount
  useEffect(() => {
    if (isAndroid) loadFolder('@android')
  }, [loadFolder])

  const openFolder = async () => {
    if (isAndroid) {
      // On Android "Open Folder" imports a file from SAF into Documents
      const p = await platformOpenFile()
      if (p) {
        await loadFolder('@android')
        await selectFile(p)
      }
    } else {
      const p = await platformOpenFolder()
      if (p) loadFolder(p)
    }
  }

  const openFile = async () => {
    if (isAndroid) {
      const p = await platformOpenFile()
      if (p) {
        await loadFolder('@android')
        await selectFile(p)
      }
    } else {
      const p = await platformOpenFile()
      if (p) selectFile(p)
    }
  }

  const selectFile = async (filePath) => {
    const existing = tabs.find(t => t.id === filePath)
    if (existing) { setActiveTabId(filePath); return }

    if (filePath.toLowerCase().endsWith('.pdf')) {
      setTabs(prev => [...prev, { id: filePath, filePath, content: filePath, savedContent: filePath }])
      setActiveTabId(filePath)
      return
    }

    const text = await platformReadFile(filePath)
    if (text !== null) {
      setTabs(prev => [...prev, { id: filePath, filePath, content: text, savedContent: text }])
      setActiveTabId(filePath)
    }
  }

  // Keep a ref so the open-file IPC listener (registered once) always
  // calls the up-to-date selectFile without needing to re-register.
  const selectFileRef = useRef(selectFile)
  useEffect(() => { selectFileRef.current = selectFile })

  // Open a file passed via command-line (default app / double-click on .md)
  useEffect(() => {
    if (!isElectron) return
    window.electronAPI.onOpenFile((filePath) => {
      const dir = filePath.replace(/\\/g, '/').split('/').slice(0, -1).join('/')
      loadFolder(dir)
      selectFileRef.current(filePath)
    })
  }, [loadFolder])

  const updateActiveContent = useCallback((newContent) => {
    setTabs(prev => prev.map(t =>
      t.id === activeTabId ? { ...t, content: newContent } : t
    ))
  }, [activeTabId])

  const saveFile = useCallback(async () => {
    if (!activeTab) return
    // a PDF tab holds its path as content: saving would overwrite the file with that text
    if (activeTab.filePath?.toLowerCase().endsWith('.pdf')) return

    if (activeTab.filePath === null) {
      // Unsaved new file — show Save dialog, write content to chosen path
      const p = await platformCreateFile(folder || '', activeTab.content)
      if (!p) return
      setTabs(prev => prev.map(t =>
        t.id === activeTabId
          ? { ...t, id: p, filePath: p, savedContent: t.content, isNew: false }
          : t
      ))
      setActiveTabId(p)
      if (folder) await loadFolder(folder)
    } else {
      const ok = await platformWriteFile(activeTab.filePath, activeTab.content)
      if (ok) {
        setTabs(prev => prev.map(t =>
          t.id === activeTabId ? { ...t, savedContent: t.content } : t
        ))
      }
    }
  }, [activeTab, activeTabId, folder, loadFolder])

  const closeTab = useCallback((tabId) => {
    setTabs(prev => {
      const idx = prev.findIndex(t => t.id === tabId)
      const next = prev.filter(t => t.id !== tabId)
      if (activeTabId === tabId) {
        const newActive = next[idx] ?? next[idx - 1] ?? null
        setActiveTabId(newActive ? newActive.id : null)
      }
      return next
    })
  }, [activeTabId])

  // Opens a blank tab — content stays in memory until the user saves
  const newFile = () => {
    const id = `unsaved-${Date.now()}`
    setTabs(prev => [...prev, { id, filePath: null, content: '', savedContent: null, isNew: true }])
    setActiveTabId(id)
  }

  // Called from sidebar "New File" button — shows Save dialog immediately
  const createFile = async () => {
    const p = await platformCreateFile(folder || '')
    if (p) {
      await loadFolder(folder || '@android')
      await selectFile(p)
    }
  }

  const deleteFile = async (filePath) => {
    const ok = await platformDeleteFile(filePath)
    if (ok) {
      closeTab(filePath)
      await loadFolder(folder || '@android')
    }
  }

  const renameFile = async (filePath, newName) => {
    const newPath = await platformRenameFile(filePath, newName)
    if (newPath) {
      setTabs(prev => prev.map(t =>
        t.id !== filePath ? t
          : newPath.toLowerCase().endsWith('.pdf') ? { ...t, id: newPath, filePath: newPath, content: newPath, savedContent: newPath }
          : { ...t, id: newPath, filePath: newPath }
      ))
      if (activeTabId === filePath) setActiveTabId(newPath)
      await loadFolder(folder || '@android')
    }
  }

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('theme', theme)
  }, [theme])

  const toggleTheme = () => setTheme(t => t === 'dark' ? 'light' : 'dark')

  useEffect(() => { localStorage.setItem('zoom', zoom) }, [zoom])
  useEffect(() => { localStorage.setItem('previewWidth', previewWidth) }, [previewWidth])
  useEffect(() => { localStorage.setItem('pageView', pageView) }, [pageView])

  const zoomIn    = useCallback(() => setZoom(z => Math.min(200, z + 10)), [])
  const zoomOut   = useCallback(() => setZoom(z => Math.max(70,  z - 10)), [])
  const resetZoom = useCallback(() => setZoom(100), [])

  const findMatches = useMemo(() => {
    if (!findQuery || !activeTab?.content) return []
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(escaped, 'gi')
    const matches = []
    let m
    while ((m = re.exec(activeTab.content)) !== null) {
      matches.push({ from: m.index, to: m.index + m[0].length })
    }
    return matches
  }, [findQuery, activeTab?.content])

  useEffect(() => { setFindCurrentIdx(0) }, [findQuery, activeTabId])
  useEffect(() => { if (!findOpen) setFindQuery('') }, [findOpen])

  const findNext = useCallback(() => {
    setFindCurrentIdx(i => findMatches.length ? (i + 1) % findMatches.length : 0)
  }, [findMatches.length])

  const findPrev = useCallback(() => {
    setFindCurrentIdx(i => findMatches.length ? (i - 1 + findMatches.length) % findMatches.length : 0)
  }, [findMatches.length])

  useEffect(() => {
    const handle = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault()
        saveFile()
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'w') {
        e.preventDefault()
        if (activeTabId) closeTab(activeTabId)
      }
      if (isElectron && e.key === 'F11') {
        e.preventDefault()
        windowControls.fullscreen()
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault()
        zoomIn()
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault()
        zoomOut()
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault()
        resetZoom()
      }
      // Tab switching
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === 'Tab') {
        e.preventDefault()
        if (tabs.length > 1) {
          const idx = tabs.findIndex(t => t.id === activeTabId)
          setActiveTabId(tabs[(idx + 1) % tabs.length].id)
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'Escape') {
        e.preventDefault()
        if (tabs.length > 1) {
          const idx = tabs.findIndex(t => t.id === activeTabId)
          setActiveTabId(tabs[(idx - 1 + tabs.length) % tabs.length].id)
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        e.preventDefault()
        if (activeTab && fileType !== 'pdf') setFindOpen(true)
      }
      if (e.key === 'Escape') {
        if (findOpen) { setFindOpen(false); return }
        if (focusMode) { setFocusMode(false); setFocusSidebarOpen(false) }
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [saveFile, closeTab, activeTabId, zoomIn, zoomOut, resetZoom, tabs, focusMode, findOpen])

  const fileName = activeTab
    ? activeTab.filePath
      ? activeTab.filePath.replace(/\\/g, '/').split('/').pop()
      : 'Untitled'
    : null

  const fileExt = fileName ? fileName.split('.').pop().toLowerCase() : ''
  const fileType = ['html', 'htm'].includes(fileExt) ? 'html'
    : fileExt === 'pdf' ? 'pdf'
    : 'markdown'
  const isDirty = activeTab
    ? activeTab.filePath === null || activeTab.content !== activeTab.savedContent
    : false

  // On Android the empty state shows "Open File" only (no folder concept)
  const showEmptyFolderOpen = !activeTab && !folder

  return (
    <div className={`app${focusMode ? ' focus-mode' : ''}`}>
      {focusMode && (
        <>
          <button
            className="focus-btn focus-btn-left"
            onClick={() => setFocusSidebarOpen(v => !v)}
            title="Files"
          >
            <svg width="18" height="15" viewBox="0 0 15 12" fill="currentColor">
              <rect y="0" width="15" height="1.5" rx="0.75"/>
              <rect y="5.25" width="15" height="1.5" rx="0.75"/>
              <rect y="10.5" width="15" height="1.5" rx="0.75"/>
            </svg>
          </button>
          <button
            className="focus-btn focus-btn-close"
            onClick={() => { setFocusMode(false); setFocusSidebarOpen(false) }}
            title="Exit focus mode (Esc)"
          >
            <svg width="16" height="16" viewBox="0 0 11 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <line x1="1" y1="1" x2="10" y2="10"/><line x1="10" y1="1" x2="1" y2="10"/>
            </svg>
          </button>
          {focusSidebarOpen && (
            <>
              <div className="focus-sidebar-overlay">
                <Sidebar
                  folder={folder}
                  fileTree={fileTree}
                  currentFile={activeTab?.filePath ?? null}
                  onSelectFile={(p) => { selectFile(p); setFocusSidebarOpen(false) }}
                  onOpenFolder={openFolder}
                  onCreateFile={createFile}
                  onRefresh={() => loadFolder(folder || '@android')}
                  onDeleteFile={deleteFile}
                  onRenameFile={renameFile}
                />
              </div>
              <div className="focus-overlay-backdrop" onClick={() => setFocusSidebarOpen(false)} />
            </>
          )}
        </>
      )}
      {isElectron && <TitleBar fileName={fileName} isDirty={isDirty} theme={theme} />}
      <div className="app-body">
        {sidebarOpen && !focusMode && (
          <Sidebar
            folder={folder}
            fileTree={fileTree}
            currentFile={activeTab?.filePath ?? null}
            onSelectFile={selectFile}
            onOpenFolder={openFolder}
            onCreateFile={createFile}
            onRefresh={() => loadFolder(folder || '@android')}
            onDeleteFile={deleteFile}
            onRenameFile={renameFile}
          />
        )}
        <div className="main-content">
          <div className="toolbar">
            <button
              className="icon-btn toolbar-icon"
              onClick={() => setSidebarOpen(v => !v)}
              title="Toggle Sidebar (Ctrl+\\)"
            >
              <svg width="20" height="16" viewBox="0 0 15 12" fill="currentColor">
                <rect y="0" width="15" height="1.5" rx="0.75"/>
                <rect y="5.25" width="15" height="1.5" rx="0.75"/>
                <rect y="10.5" width="15" height="1.5" rx="0.75"/>
              </svg>
            </button>
            <div className="mode-toggle">
              <button className={`mode-btn ${mode === 'edit' ? 'active' : ''}`} onClick={() => setMode('edit')}>Edit</button>
              <button className={`mode-btn ${mode === 'split' ? 'active' : ''}`} onClick={() => setMode('split')}>Split</button>
              <button className={`mode-btn ${mode === 'preview' ? 'active' : ''}`} onClick={() => setMode('preview')}>Preview</button>
            </div>
            {activeTab && fileType !== 'pdf' && (
              <button
                className={`toolbar-btn${pageView ? ' view-active' : ''}`}
                onClick={() => setPageView(v => !v)}
                title="Toggle page view"
              >Page</button>
            )}
            {activeTab && fileType !== 'pdf' && (mode === 'preview' || mode === 'split') && (
              <div className="width-slider-wrap">
                <input
                  type="range"
                  className="width-slider"
                  min={400} max={1440} step={20}
                  value={previewWidth}
                  onChange={e => setPreviewWidth(Number(e.target.value))}
                  title={`Preview width: ${previewWidth >= 1440 ? 'Full' : previewWidth + 'px'}`}
                />
                <span className="width-label">{previewWidth >= 1440 ? '↔' : previewWidth}</span>
              </div>
            )}
            {activeTab && fileType !== 'pdf' && (
              <button
                className={`icon-btn${focusMode ? ' view-active' : ''}`}
                onClick={() => { setFocusMode(v => !v); setFocusSidebarOpen(false) }}
                title="Focus mode (Esc to exit)"
              >
                <svg width="18" height="18" viewBox="0 0 13 13" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                  <path d="M1 4V1h3M9 1h3v3M12 9v3H9M4 12H1V9"/>
                </svg>
              </button>
            )}
            <div className="toolbar-spacer" />
            <button className="toolbar-btn" onClick={newFile} title="New File">New</button>
            {showEmptyFolderOpen && (
              <button className="toolbar-btn" onClick={openFile}>Open File</button>
            )}
            {activeTab && fileType !== 'pdf' && (
              <button
                className={`toolbar-btn save-btn ${isDirty ? 'dirty' : ''}`}
                onClick={saveFile}
                title="Save (Ctrl+S)"
              >
                {isDirty ? '● Save' : 'Saved'}
              </button>
            )}
            <div className="zoom-controls">
              <button className="zoom-btn" onClick={zoomOut} title="Zoom Out (Ctrl+-)">−</button>
              <button className="zoom-level" onClick={resetZoom} title="Reset Zoom (Ctrl+0)">{zoom}%</button>
              <button className="zoom-btn" onClick={zoomIn} title="Zoom In (Ctrl+=)">+</button>
            </div>
            <button className="icon-btn" onClick={toggleTheme} title="Toggle theme">
              {theme === 'dark' ? (
                <svg width="19" height="19" viewBox="0 0 14 14" fill="none">
                  <circle cx="7" cy="7" r="3" stroke="currentColor" strokeWidth="1.4"/>
                  <line x1="7" y1="0.5" x2="7" y2="2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
                  <line x1="7" y1="12" x2="7" y2="13.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
                  <line x1="0.5" y1="7" x2="2" y2="7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
                  <line x1="12" y1="7" x2="13.5" y2="7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
                  <line x1="2.4" y1="2.4" x2="3.4" y2="3.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
                  <line x1="10.6" y1="10.6" x2="11.6" y2="11.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
                  <line x1="11.6" y1="2.4" x2="10.6" y2="3.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
                  <line x1="3.4" y1="10.6" x2="2.4" y2="11.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 13 13" fill="none">
                  <path d="M12 7.5A5.5 5.5 0 015.5 1a5.5 5.5 0 100 11A5.5 5.5 0 0012 7.5z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"/>
                </svg>
              )}
            </button>
            {isElectron && (
              <button className="icon-btn" onClick={() => windowControls.fullscreen()} title="Fullscreen (F11)">
                <svg width="18" height="18" viewBox="0 0 13 13" fill="none">
                  <path d="M1 4.5V1h3.5M8.5 1H12v3.5M12 8.5V12H8.5M4.5 12H1V8.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>
            )}
          </div>

          <TabBar
            tabs={tabs}
            activeTabId={activeTabId}
            onSelect={setActiveTabId}
            onClose={closeTab}
            onOpen={openFile}
          />
          {findOpen && fileType !== 'pdf' && (
            <FindBar
              query={findQuery}
              onChange={setFindQuery}
              total={findMatches.length}
              current={findCurrentIdx}
              onNext={findNext}
              onPrev={findPrev}
              onClose={() => setFindOpen(false)}
            />
          )}

          {!activeTab ? (
            <div className="empty-state">
              <div className="empty-inner">
                <div className="empty-logo">
                  <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
                    <rect width="48" height="48" rx="12" fill="rgba(124,106,255,0.12)"/>
                    <path d="M12 14h24M12 20h16M12 26h20M12 32h12" stroke="#7c6aff" strokeWidth="2.5" strokeLinecap="round"/>
                  </svg>
                </div>
                <h2>MD Reader</h2>
                <p>Open a folder to browse your notes, or open a single file.</p>
                <div className="empty-actions">
                  <button className="btn-primary" onClick={newFile}>New File</button>
                  {!isAndroid && <button className="btn-secondary" onClick={openFolder}>Open Folder</button>}
                  <button className="btn-secondary" onClick={openFile}>Open File</button>
                </div>
              </div>
            </div>
          ) : fileType === 'pdf' ? (
            <div className="content-area mode-preview">
              <div className="preview-pane">
                <Preview content={activeTab.content} fileType="pdf" zoom={zoom} previewWidth={previewWidth} pageView={false} />
              </div>
            </div>
          ) : (
            <div className={`content-area mode-${mode}${pageView ? ' page-view' : ''}`}>
              {(mode === 'edit' || mode === 'split') && (
                <div className="editor-pane">
                  <Editor
                    key={activeTab.id}
                    value={activeTab.content}
                    onChange={updateActiveContent}
                    theme={theme}
                    fileType={fileType}
                    zoom={zoom}
                    findMatches={findMatches}
                    findCurrentIdx={findCurrentIdx}
                  />
                </div>
              )}
              {mode === 'split' && <div className="pane-divider" />}
              {(mode === 'preview' || mode === 'split') && (
                <div className="preview-pane">
                  <Preview content={activeTab.content} fileType={fileType} zoom={zoom} previewWidth={previewWidth} pageView={pageView} findQuery={findQuery} findCurrentIdx={findCurrentIdx} />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
