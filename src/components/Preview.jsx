import { useMemo, useEffect, useState, useRef } from 'react'
import { marked } from 'marked'
import { openExternal } from '../platform.js'

function handlePreviewLinkClick(e) {
  const a = e.target.closest('a[href]')
  if (!a) return
  const href = a.getAttribute('href')
  if (!href || href === 'javascript:;' || href === 'javascript:void(0)') return
  e.preventDefault()
  if (href.startsWith('#')) {
    const id = href.slice(1)
    if (id) {
      const el = document.getElementById(id) || document.querySelector(`[name="${id}"]`)
      el?.scrollIntoView({ behavior: 'smooth' })
    }
    return
  }
  if (/^https?:\/\//.test(href) || /^mailto:/.test(href)) {
    openExternal(href)
  }
}

marked.use({ gfm: true, breaks: false })

const INTERCEPTOR = `
<script>
(function () {
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href]');
    if (!a) return;
    var href = a.getAttribute('href');
    if (!href || href === 'javascript:;' || href === 'javascript:void(0)') return;

    if (href.startsWith('#')) {
      e.preventDefault();
      var id = href.slice(1);
      if (!id) return;
      var el = document.getElementById(id) || document.querySelector('[name="' + id + '"]');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    if (/^https?:\\/\\//.test(href) || /^mailto:/.test(href)) {
      e.preventDefault();
      window.parent.postMessage({ type: 'open-external', url: href }, '*');
      return;
    }

    // relative / other — block navigation so the frame doesn't blank
    e.preventDefault();
  }, true);
})();
<\/script>
`

function injectInterceptor(html) {
  if (/<\/body>/i.test(html)) return html.replace(/<\/body>/i, INTERCEPTOR + '</body>')
  if (/<\/html>/i.test(html)) return html.replace(/<\/html>/i, INTERCEPTOR + '</html>')
  return html + INTERCEPTOR
}

function highlightMatches(html, query, currentIdx) {
  if (!query) return html
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(escaped, 'gi')
  let matchIdx = 0
  // Only replace in text nodes (split on HTML tags, skip tags themselves)
  const parts = html.split(/(<[^>]+>)/g)
  return parts.map(part => {
    if (part.startsWith('<')) return part
    return part.replace(re, (match) => {
      const cls = matchIdx++ === currentIdx ? 'search-highlight search-current' : 'search-highlight'
      return `<mark class="${cls}">${match}</mark>`
    })
  }).join('')
}

export default function Preview({ content, fileType = 'markdown', zoom = 100, previewWidth = 700, pageView = false, findQuery = '', findCurrentIdx = 0 }) {
  const [currentPage, setCurrentPage] = useState(0)
  const scrollRef = useRef(null)

  useEffect(() => {
    const handler = (e) => {
      if (e.data?.type === 'open-external' && typeof e.data.url === 'string') {
        openExternal(e.data.url)
      }
    }
    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
  }, [])

  const html = useMemo(() => {
    if (fileType === 'html') return null
    if (!content?.trim()) return '<div class="preview-empty"><p>Nothing to preview yet.</p><p class="preview-empty-hint">Start writing in the editor — Markdown renders here live.</p></div>'
    return marked.parse(content)
  }, [content, fileType])

  const highlightedHtml = useMemo(() => {
    if (!html || !findQuery) return html
    return highlightMatches(html, findQuery, findCurrentIdx)
  }, [html, findQuery, findCurrentIdx])

  const previewRef = useRef(null)
  useEffect(() => {
    if (!findQuery) return
    const el = previewRef.current?.querySelector('.search-current')
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [findCurrentIdx, findQuery])

  const pages = useMemo(() => {
    if (!pageView || !html) return null
    const split = html.split(/<hr\s*\/?>/gi).map(p => p.trim()).filter(Boolean)
    return split.length ? split : [html]
  }, [html, pageView])

  // Reset to first page when content changes
  useEffect(() => { setCurrentPage(0) }, [pages])

  // Keep scroll area focused so ↑/↓ scroll natively
  useEffect(() => {
    if (pageView && scrollRef.current) scrollRef.current.focus({ preventScroll: true })
  }, [pageView, currentPage])

  // Keyboard navigation — only when page view is active, never when editor has focus
  useEffect(() => {
    if (!pageView || !pages) return
    const handle = (e) => {
      if (document.activeElement?.closest('.cm-editor')) return
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        setCurrentPage(p => Math.min(pages.length - 1, p + 1))
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setCurrentPage(p => Math.max(0, p - 1))
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [pageView, pages])

  const maxWidthStyle = previewWidth >= 1440 ? 'none' : `${previewWidth}px`
  const zoomStyle = { zoom: zoom / 100 }

  if (fileType === 'html') {
    return (
      <iframe
        className="html-preview-frame"
        style={{ zoom: zoom / 100 }}
        srcDoc={injectInterceptor(content || '')}
        sandbox="allow-scripts allow-same-origin"
        title="HTML Preview"
      />
    )
  }

  if (fileType === 'pdf') {
    // # ? and % are legal in Windows file names but mean something else in a URL
    const pdfUrl = `file:///${encodeURI(content.replace(/\\/g, '/').replace(/^\/+/, '')).replace(/#/g, '%23').replace(/\?/g, '%3F')}`
    return (
      <iframe
        className="pdf-frame"
        src={pdfUrl}
        title="PDF Preview"
      />
    )
  }

  if (pageView && pages) {
    const total = pages.length
    const idx = Math.min(currentPage, total - 1)
    const progress = total > 1 ? (idx / (total - 1)) * 100 : 100

    const highlightedPage = findQuery ? highlightMatches(pages[idx], findQuery, findCurrentIdx) : pages[idx]
    return (
      <div className="preview-page-stage">
        <div className="page-scroll-area" ref={scrollRef} tabIndex={-1}>
          <div className="preview-page" style={{ width: '100%', maxWidth: maxWidthStyle }}>
            <div
              className="preview-content"
              ref={previewRef}
              style={{ ...zoomStyle, maxWidth: 'none', margin: 0, padding: '48px 56px 52px' }}
              onClick={handlePreviewLinkClick}
              dangerouslySetInnerHTML={{ __html: highlightedPage }}
            />
          </div>
        </div>
        <div className="page-bottom-bar">
          <div className="page-nav">
            <button
              className="page-nav-btn"
              onClick={() => setCurrentPage(p => Math.max(0, p - 1))}
              disabled={idx === 0}
              title="Previous page (←)"
            >←</button>
            <span className="page-num">{idx + 1} / {total}</span>
            <button
              className="page-nav-btn"
              onClick={() => setCurrentPage(p => Math.min(total - 1, p + 1))}
              disabled={idx === total - 1}
              title="Next page (→)"
            >→</button>
          </div>
          <div className="page-progress-track">
            <div className="page-progress-fill" style={{ width: `${progress}%` }} />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      ref={previewRef}
      className="preview-content"
      style={{ ...zoomStyle, maxWidth: maxWidthStyle }}
      onClick={handlePreviewLinkClick}
      dangerouslySetInnerHTML={{ __html: highlightedHtml }}
    />
  )
}
