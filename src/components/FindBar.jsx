import { useEffect, useRef } from 'react'

export default function FindBar({ query, onChange, total, current, onNext, onPrev, onClose }) {
  const inputRef = useRef(null)

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  return (
    <div className="find-bar">
      <input
        ref={inputRef}
        className="find-input"
        type="text"
        placeholder="Find in document…"
        value={query}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Escape') { e.stopPropagation(); onClose() }
          else if (e.key === 'Enter') { e.preventDefault(); e.shiftKey ? onPrev() : onNext() }
        }}
        spellCheck={false}
      />
      <span className="find-count">
        {query ? (total === 0 ? 'No results' : `${current + 1} / ${total}`) : ''}
      </span>
      <button className="find-nav-btn" onClick={onPrev} disabled={total === 0} title="Previous (Shift+Enter)">↑</button>
      <button className="find-nav-btn" onClick={onNext} disabled={total === 0} title="Next (Enter)">↓</button>
      <button className="find-close-btn" onClick={onClose} title="Close (Esc)">×</button>
    </div>
  )
}
