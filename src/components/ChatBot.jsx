import React, { useEffect, useMemo, useRef, useState } from 'react'

const ORANGE = 'rgb(255, 175, 43)'
const ORANGE_ALT = 'rgb(255, 157, 0)'
const BLUE = 'rgb(17, 146, 238)'

function uid() {
  return Math.random().toString(36).slice(2, 9)
}

const STORAGE_KEY = 'chat_session_id'
function getSessionId() {
  try {
    let id = localStorage.getItem(STORAGE_KEY)
    if (!id) {
      id = 'user_' + uid()
      localStorage.setItem(STORAGE_KEY, id)
    }
    return id
  } catch {
    return 'user_' + uid()
  }
}

function priceToNumber(val) {
  if (!val || typeof val !== 'string') return NaN
  const cleaned = val.replace(/[^0-9.]/g, '')
  const n = parseFloat(cleaned)
  return Number.isFinite(n) ? n : NaN
}

async function postChat({ sessionId, userPrompt }) {
  const endpoint = (import.meta?.env?.VITE_CHAT_API || '/api/chat')
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, userPrompt }),
  })
  if (!res.ok) throw new Error('Bad response')
  const data = await res.json()
  return data
}

function escapeHtml(str = '') {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function markdownToHtml(md = '') {
  const escaped = escapeHtml(md)
  const withCode = escaped.replace(/`([^`]+)`/g, '<code>$1</code>')
  const withBold = withCode.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  const withItal = withBold.replace(/(^|\s)\*([^*]+)\*(?=\s|$)/g, '$1<em>$2</em>')
  const withLinks = withItal.replace(/\[([^\]]+)\]\((https?:[^\)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1<\/a>')
  const lines = withLinks.split(/\n+/)
  const listItems = []
  let html = ''
  for (const line of lines) {
    if (/^\s*[-*]\s+/.test(line)) {
      listItems.push(line.replace(/^\s*[-*]\s+/, ''))
    } else {
      if (listItems.length) {
        html += '<ul>' + listItems.map((li) => `<li>${li}</li>`).join('') + '</ul>'
        listItems.length = 0
      }
      if (line.trim()) html += `<p>${line}</p>`
    }
  }
  if (listItems.length) {
    html += '<ul>' + listItems.map((li) => `<li>${li}</li>`).join('') + '</ul>'
  }
  return html || `<p>${escaped}</p>`
}

function StarRow({ rating }) {
  const baseId = React.useMemo(() => uid(), [])
  const val = Math.max(0, Math.min(5, parseFloat(rating || '0') || 0))
  const stars = []
  for (let i = 0; i < 5; i++) {
    const pct = Math.max(0, Math.min(1, val - i))
    const id = `${baseId}-g${i}`
    if (pct <= 0 || pct >= 1) {
      stars.push(
        <svg key={i} className="star" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 .587l3.668 7.431 8.2 1.193-5.934 5.787 1.401 8.168L12 18.896 4.665 23.166l1.401-8.168L.132 9.211l8.2-1.193z" fill={pct >= 1 ? '#f59e0b' : '#cbd5e1'} />
        </svg>
      )
    } else {
      stars.push(
        <svg key={i} className="star" viewBox="0 0 24 24" aria-hidden="true">
          <defs>
            <linearGradient id={id} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset={`${pct * 100}%`} stopColor="#f59e0b" />
              <stop offset={`${pct * 100}%`} stopColor="#cbd5e1" />
            </linearGradient>
          </defs>
          <path d="M12 .587l3.668 7.431 8.2 1.193-5.934 5.787 1.401 8.168L12 18.896 4.665 23.166l1.401-8.168L.132 9.211l8.2-1.193z" fill={`url(#${id})`} />
        </svg>
      )
    }
  }
  return <div className="stars" aria-label={`Rating ${val.toFixed(1)} of 5`}>{stars}</div>
}

export default function ChatBot({
  botName = 'Husqy Ai',
  botAvatar = 'https://media2.giphy.com/media/v1.Y2lkPTc5MGI3NjExeGNtbDkxdHFwMWVvN3ZoNjV4cXpieTM0a2U2a2Zld3hoaWIxd2dvOCZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/S60CrN9iMxFlyp7uM8/giphy.gif',
  initialOpen = false,
  initialMessages,
  onSend,
}) {
  const [isOpen, setIsOpen] = useState(initialOpen)
  const [isMax, setIsMax] = useState(false)
  const [messages, setMessages] = useState(() => {
    if (Array.isArray(initialMessages) && initialMessages.length) return initialMessages
    return [
      {
        id: uid(),
        sender: 'bot',
        type: 'text',
        text: "Hi! I'm DIYA, your travel assistant. I can help you book flights and hotels or manage your trips.",
        quickReplies: ['Book Flight', 'Find Hotels', 'Cancel Ticket'],
      },
    ]
  })
  const [input, setInput] = useState('')
  const [typing, setTyping] = useState(false)
  const containerRef = useRef(null)
  const sessionIdRef = useRef(null)
  const [resFilter, setResFilter] = useState({ type: 'all', minRating: 0, priceRange: 'all' })
  const [resPage, setResPage] = useState(1)
  const [gridCols, setGridCols] = useState(0)
  const gridRef = useRef(null)

  useEffect(() => {
    sessionIdRef.current = getSessionId()
  }, [])

  function scrollToBottom(smooth = false) {
    const el = containerRef.current
    if (!el) return
    const doScroll = () => {
      try {
        el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
      } catch {
        el.scrollTop = el.scrollHeight
      }
    }
    if (typeof window !== 'undefined' && 'requestAnimationFrame' in window) {
      requestAnimationFrame(() => {
        doScroll()
        setTimeout(doScroll, 0)
      })
    } else {
      doScroll()
      setTimeout(doScroll, 0)
    }
  }

  useMemo(() => ({ ORANGE, ORANGE_ALT, BLUE }), [])

  useEffect(() => {
    scrollToBottom(true)
  }, [messages, typing])

  useEffect(() => {
    setResPage(1)
  }, [resFilter, messages])

  useEffect(() => {
    function computeCols() {
      const el = gridRef.current
      if (!el) return
      const w = el.clientWidth || 0
      const min = 180
      const cols = Math.max(1, Math.floor(w / min))
      setGridCols(cols)
    }
    computeCols()
    const onResize = () => computeCols()
    window.addEventListener('resize', onResize)
    const t = setTimeout(computeCols, 0)
    return () => { window.removeEventListener('resize', onResize); clearTimeout(t) }
  }, [])

  useEffect(() => {
    if (isOpen) scrollToBottom(false)
  }, [isOpen])

  useEffect(() => {
    if (isOpen) scrollToBottom(false)
  }, [isMax])

  function resetChat() {
    setMessages([
      {
        id: uid(),
        sender: 'bot',
        type: 'text',
        text: "Hi! I'm DIYA, your travel assistant. I can help you book flights and hotels or manage your trips.",
        quickReplies: ['Book Flight', 'Find Hotels', 'Cancel Ticket'],
      },
    ])
  }

  function pushUserMessage(text) {
    const msg = { id: uid(), sender: 'user', type: 'text', text }
    setMessages((m) => [...m, msg])
  }

  function pushBotMessage(payload) {
    const msg = { id: uid(), sender: 'bot', ...payload }
    setMessages((m) => [...m, msg])
  }

  async function sendToBackend(text) {
    setTyping(true)
    try {
      const data = await postChat({ sessionId: sessionIdRef.current || getSessionId(), userPrompt: text })
      if (data && typeof data.text === 'string' && data.text.trim()) {
        pushBotMessage({ type: 'text', text: data.text })
      }
      if (Array.isArray(data?.dbData) && data.dbData.length) {
        const results = data.dbData.map((item) => ({
          id: item.attraction_id || uid(),
          type: item.type || 'item',
          title: item.name || 'Untitled',
          price: item.price || '',
          numericPrice: priceToNumber(item.price || ''),
          rating: item.rating || '',
          image: Array.isArray(item.imagelinks) && item.imagelinks[0] ? item.imagelinks[0] : '',
          link: item.link || '',
          description: item.description || '',
          location: item.location?.name || '',
          ctaLabel: 'View',
        }))
        pushBotMessage({ type: 'results', results })
      }
    } catch (err) {
      pushBotMessage({
        type: 'text',
        text: "I'm having trouble reaching the server right now. Please try again.",
        quickReplies: ['Book Flight', 'Find Hotels', 'Cancel Ticket'],
      })
    } finally {
      setTyping(false)
    }
  }

  function handleSend() {
    const text = input.trim()
    if (!text) return
    setInput('')
    pushUserMessage(text)
    if (onSend) onSend(text)
    sendToBackend(text)
  }

  function handleChipClick(label) {
    pushUserMessage(label)
    sendToBackend(label)
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <>
      <style>{`
        .diyachat-root { --color-primary: ${BLUE}; --color-accent: ${ORANGE}; --color-accent-2: ${ORANGE_ALT}; --color-white: #ffffff; --color-light: #eef2f6; --color-secondary: ${ORANGE}; --color-text: #0f172a }

        .diyachat-floating { position: fixed; right: 1rem; bottom: max(1rem, env(safe-area-inset-bottom)); z-index: 1040 }
        .diyachat-open-btn { background: var(--color-primary); color: #fff; width: 56px; height: 56px; border-radius: 50%; border: none; box-shadow: 0 10px 20px rgba(0,0,0,.2); transition: transform .2s ease, box-shadow .2s ease }
        .diyachat-open-btn:hover { transform: translateY(-2px); box-shadow: 0 12px 24px rgba(0,0,0,.24) }

        .diyachat-window { width: 360px; height: 70vh; background: var(--color-light); border: 1px solid var(--color-light); border-radius: 12px; overflow: hidden; box-shadow: 0 16px 48px rgba(0,0,0,.24); transform-origin: bottom right; opacity: 0; transform: translateY(12px) scale(.98); transition: opacity .2s ease, transform .2s ease; display: flex; flex-direction: column; min-height: 0 }
        .diyachat-window.open { opacity: 1; transform: translateY(0) scale(1) }
        .diyachat-window.max { position: fixed; inset: 0; width: 100vw; height: 100vh; max-height: 100vh; border-radius: 0; z-index: 1050 }
.diyachat-window.max .diyachat-header { padding-top: calc(.5rem + env(safe-area-inset-top)) }
.diyachat-window.max .composer { padding-bottom: calc(.75rem + env(safe-area-inset-bottom)) }

        .diyachat-header { display: flex; justify-content: space-between; align-items: center; padding: .5rem .5rem; background: var(--color-white); color: var(--color-primary) }
        .diyachat-title { font-weight: 700; font-size: .95rem; line-height: 1.1; display: inline-block; background: linear-gradient(90deg, #1192EE 10%, #FF9D00 100%); -webkit-background-clip: text; background-clip: text; color: transparent; -webkit-text-fill-color: transparent }
        .diyachat-actions { display: flex; gap: .25rem; align-items: center }
        .diyachat-iconbtn { padding: .35rem; border-radius: .5rem; background: transparent; border: none; color: var(--color-primary); transition: background .2s ease; cursor: pointer }
        .diyachat-iconbtn:hover { background: rgba(17,146,238,.08) }

        .diyachat-body { display: flex; flex-direction: column; height: 100%; flex: 1; min-height: 0 }
        .diyachat-scroll { flex: 1; overflow-y: auto; padding: .5rem; background: var(--color-light); min-height: 0; -webkit-overflow-scrolling: touch; overscroll-behavior: contain }
        .hide-scrollbar::-webkit-scrollbar { display: none }
        .hide-scrollbar { scrollbar-width: none; -ms-overflow-style: none }

        .msg { display: flex; width: 100%; margin-bottom: .5rem }
        .msg.bot { justify-content: flex-start; align-items: flex-start }
        .msg.user { justify-content: flex-end; align-items: flex-start }
        .avatar { width: 32px; height: 32px; border-radius: 9999px; overflow: hidden; flex-shrink: 0; margin-right: .5rem }

        .bubble { display: inline-block; padding: .5rem .75rem; border-radius: 16px; position: relative; box-shadow: 0 .125rem .25rem rgba(0,0,0,.05); background: var(--color-white); border: 1px solid var(--color-light); max-width: 90%; word-break: break-word; white-space: pre-line }
        .bubble.user { background: var(--color-primary); color: #fff; border-color: var(--color-primary) }
        .bubble .chipbar { margin-top: .5rem; display: flex; gap: .5rem; flex-wrap: wrap }
        .chip { border: 1px solid var(--color-primary); color: var(--color-primary); background: var(--color-white); border-radius: 9999px; padding: .25rem .6rem; font-size: .8rem }
        .chip:hover { background: var(--color-primary); color: #fff }

        .typing { display: inline-flex; gap: 6px; align-items: center }

        .md p { margin: .25rem 0 }
        .md ul { margin: .25rem 0 .25rem 1rem; padding: 0; }
        .md li { margin: .1rem 0 }
        .md code { background: #0f172a0d; padding: .1rem .3rem; border-radius: 4px; font-family: ui-monospace, Menlo, monospace }
        .md a { color: var(--color-primary); text-decoration: underline }
        .dot { width: 6px; height: 6px; border-radius: 50%; background: #999; opacity: .8; animation: bounce 1s infinite }
        .dot:nth-child(2) { animation-delay: .15s }
        .dot:nth-child(3) { animation-delay: .3s }
        @keyframes bounce { 0%, 80%, 100% { transform: translateY(0); opacity: .5 } 40% { transform: translateY(-4px); opacity: 1 } }

        .result-card { border: 0; box-shadow: 0 2px 10px rgba(0,0,0,.06); overflow: hidden; border-radius: 12px }
        .result-title { color: #0f172a; font-weight: 600; font-size: .9rem }
        .result-price { color: var(--color-primary); font-weight: 700; font-size: .9rem }
        .cta { background: ${ORANGE_ALT}; border: 1px solid ${ORANGE_ALT}; color: #fff; border-radius: 10px; padding: .25rem .6rem; font-size: .8rem }
        .cta:hover { background: ${ORANGE}; border-color: ${ORANGE} }

        /* New compact card grid */
        .result-toolbar { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; margin-bottom: .5rem }
        .filter-chip { padding: .3rem .6rem; border-radius: 9999px; border: 1px solid var(--color-light); background: var(--color-white); color: #0f172a; font-size: .8rem; cursor: pointer }
        .filter-chip.active { border-color: var(--color-primary); color: var(--color-primary); box-shadow: 0 0 0 .1rem rgba(17,146,238,.12) }
        .rating-chip { padding: .3rem .6rem; border-radius: 9999px; border: 1px solid var(--color-light); background: var(--color-white); font-size: .8rem; cursor: pointer }
        .rating-chip.active { border-color: var(--color-primary); color: var(--color-primary) }

        .result-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: .75rem }
        .trip-card { position: relative; height: 220px; border-radius: 16px; overflow: hidden; background: #000; cursor: default }
        .trip-img { width: 100%; height: 100%; object-fit: cover; display: block; filter: saturate(1) contrast(1.05) }
        .badge { position: absolute; top: .5rem; padding: .25rem .45rem; border-radius: 9999px; background: rgba(0,0,0,.55); color: #fff; backdrop-filter: blur(2px); -webkit-backdrop-filter: blur(2px) }
        .badge.rating { left: .5rem; display: inline-flex; align-items: center; gap: .25rem }
        .badge.type { right: .5rem }
        .badge.price { left: .5rem; bottom: .5rem; top: auto }
        .overlay { position: absolute; inset: auto 0 0 0; padding: .75rem; background: linear-gradient(180deg, rgba(0,0,0,.0) 0%, rgba(0,0,0,.65) 45%, rgba(0,0,0,.85) 100%); color: #fff; transform: translateY(55%); transition: transform .2s ease }
        .trip-card:hover .overlay { transform: translateY(0) }
        .overlay-title { font-weight: 700; font-size: .95rem }
        .overlay-desc { font-size: .8rem; color: #e5e7eb; margin-top: .25rem; max-height: 0; opacity: 0; overflow: hidden; transition: max-height .25s ease, opacity .25s ease }
        .trip-card:hover .overlay-desc { max-height: 6.5em; opacity: 1 }

        .pager { display: flex; align-items: center; gap: .5rem; justify-content: flex-end; padding: .5rem .25rem 0 }
        .page-btn { background: transparent; border: none; color: var(--color-primary); padding: .2rem .4rem; border-radius: .4rem; cursor: pointer }
        .page-btn.active { color: #0f172a; font-weight: 700; cursor: default }
        .page-btn[disabled] { opacity: .4; cursor: not-allowed }

        .footer { border-top: 1px solid var(--color-light); background: var(--color-light) }
        .footer-top { padding: .5rem .75rem; }
        .suggest { font-size: .75rem; color: #6b7280; text-align: left }
        .suggest button { color: var(--color-primary); font-weight: 600; background: transparent; border: none; padding: 0 }

        .composer { padding: .75rem .75rem }
        .rowx { display: flex; align-items: center; gap: .5rem }
        .icon-round { padding: .5rem; border-radius: 9999px; border: 1px solid var(--color-light); background: var(--color-white); color: var(--color-primary); cursor: pointer }
        .icon-round:hover { background: var(--color-light) }
        .input-wrap { position: relative; flex: 1; display: flex; align-items: center }
        .field { width: 100%; padding: .5rem .75rem; padding-right: 6rem; border: 1px solid var(--color-light); border-radius: 12px; outline: none; transition: box-shadow .2s ease, border-color .2s ease; color: #111827; background: var(--color-white) }
        .field::placeholder { color: #6b7280 }
        .field:focus { border-color: var(--color-primary); box-shadow: 0 0 0 .15rem rgba(17,146,238,.15) }
        .btn-mic, .btn-send { position: absolute; top: 50%; transform: translateY(-50%); padding: .4rem; border-radius: 9999px; border: 1px solid var(--color-light); background: var(--color-white); cursor: pointer }
        .btn-mic { right: 3rem; color: var(--color-primary) }
        .btn-send { right: .5rem }
        .btn-send:disabled { color: #9ca3af; cursor: not-allowed }

        @media (max-width: 576px) { .diyachat-window { width: calc(100vw - 1rem); height: 80vh } }
        .fade-in { animation: fadein .25s ease both }
        @keyframes fadein { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: translateY(0) } }
      `}</style>

      <div className="diyachat-root diyachat-floating">
        {!isOpen && (
          <button aria-label="Open chat" className="diyachat-open-btn d-flex align-items-center justify-content-center" onClick={() => setIsOpen(true)}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M2 12c0-5.523 4.477-10 10-10s10 4.477 10 10-4.477 10-10 10c-1.66 0-3.226-.403-4.6-1.116L2 22l1.116-5.4A9.963 9.963 0 0 1 2 12Z" fill="currentColor" opacity=".15"/>
              <path d="M7 9h10M7 12h10M7 15h7" stroke="#fff" strokeWidth="2" strokeLinecap="round"/>
            </svg>
          </button>
        )}

        <div className={`diyachat-window ${isOpen ? 'open' : 'd-none'} ${isMax ? 'max' : ''}`}>
          <div className="diyachat-header">
            <div className="d-flex align-items-center gap-2">
              <div className="avatar"><img src={botAvatar} alt="Chatbot Logo" className="w-100 h-100 object-fit-cover" /></div>
              <div className="flex-grow-1">
                <div className="diyachat-title">{botName}</div>
              </div>
            </div>
            <div className="diyachat-actions">
              <button className="diyachat-iconbtn" title="Clear Chat" aria-label="Clear chat history" onClick={resetChat}>
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 6h18"></path>
                  <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path>
                  <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path>
                  <line x1="10" x2="10" y1="11" y2="17"></line>
                  <line x1="14" x2="14" y1="11" y2="17"></line>
                </svg>
              </button>
              <button className="diyachat-iconbtn" title={isMax ? 'Restore' : 'Maximize'} aria-label={isMax ? 'Restore chat size' : 'Maximize chat'} onClick={() => setIsMax((v) => !v)}>
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M15 3h6v6"></path>
                  <path d="m21 3-7 7"></path>
                  <path d="m3 21 7-7"></path>
                  <path d="M9 21H3v-6"></path>
                </svg>
              </button>
              <button className="diyachat-iconbtn" title="Close Chat" aria-label="Close chat" onClick={() => setIsOpen(false)}>
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 6 6 18"></path>
                  <path d="m6 6 12 12"></path>
                </svg>
              </button>
            </div>
          </div>

          <div className="diyachat-body">
            <div ref={containerRef} className="diyachat-scroll hide-scrollbar">
              {messages.map((m) => (
                <div key={m.id} className={`msg ${m.sender === 'user' ? 'user' : 'bot'} fade-in`}>
                  {m.sender === 'bot' && (
                    <div className="avatar"><img src={botAvatar} alt="Chatbot Logo" className="w-100 h-100 object-fit-cover" /></div>
                  )}
                  {m.type === 'text' && (
                    <div className={`bubble ${m.sender === 'user' ? 'user' : ''}`}>
                      {m.sender === 'bot' ? (
                        <div className="md" dangerouslySetInnerHTML={{ __html: markdownToHtml(m.text) }} />
                      ) : (
                        <div>{m.text}</div>
                      )}
                      {Array.isArray(m.quickReplies) && m.quickReplies.length > 0 && (
                        <div className="chipbar">
                          {m.quickReplies.map((q) => (
                            <button key={q} className="chip" onClick={() => handleChipClick(q)}>{q}</button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {m.type === 'results' && (
                    <div className="bubble">
                      {(() => {
                        const rows = Array.isArray(m.results) ? m.results : []
                        const hasPrice = rows.some((x) => Number.isFinite(x.numericPrice) || Number.isFinite(priceToNumber(x.price)))
                        const hasRating = rows.some((x) => parseFloat(x.rating || '0') > 0)
                        const tset = new Set(rows.map((x) => (x.type || '').toLowerCase().includes('eatery') ? 'eatery' : (x.type || '').toLowerCase().includes('product') ? 'attraction_product' : (x.type || '').toLowerCase().includes('attraction') ? 'attraction' : null).filter(Boolean))
                        const showType = tset.has('eatery') && tset.has('attraction') && tset.has('attraction_product')
                        if (!(showType || hasPrice || hasRating)) return null
                        return (
                          <div className="result-toolbar">
                            <div className="d-flex gap-2 flex-wrap">
                              {showType && (
                                <>
                                  <button className={`filter-chip ${resFilter.type === 'all' ? 'active' : ''}`} onClick={() => setResFilter((f) => ({ ...f, type: 'all' }))}>All</button>
                                  <button className={`filter-chip ${resFilter.type === 'attraction' ? 'active' : ''}`} onClick={() => setResFilter((f) => ({ ...f, type: 'attraction' }))}>🏝️ Attraction</button>
                                  <button className={`filter-chip ${resFilter.type === 'attraction_product' ? 'active' : ''}`} onClick={() => setResFilter((f) => ({ ...f, type: 'attraction_product' }))}>🎁 Attraction Product</button>
                                  <button className={`filter-chip ${resFilter.type === 'eatery' ? 'active' : ''}`} onClick={() => setResFilter((f) => ({ ...f, type: 'eatery' }))}>🍽️ Eatery</button>
                                </>
                              )}
                              {hasPrice && (
                                <>
                                  <span className="ms-1" style={{opacity:.6}}>Price:</span>
                                  <button className={`filter-chip ${resFilter.priceRange === 'all' ? 'active' : ''}`} onClick={() => setResFilter((f) => ({ ...f, priceRange: 'all' }))}>All</button>
                                  <button className={`filter-chip ${resFilter.priceRange === 'lt2k' ? 'active' : ''}`} onClick={() => setResFilter((f) => ({ ...f, priceRange: 'lt2k' }))}>Under ₹2k</button>
                                  <button className={`filter-chip ${resFilter.priceRange === '2to5' ? 'active' : ''}`} onClick={() => setResFilter((f) => ({ ...f, priceRange: '2to5' }))}>₹2k–₹5k</button>
                                  <button className={`filter-chip ${resFilter.priceRange === '5to10' ? 'active' : ''}`} onClick={() => setResFilter((f) => ({ ...f, priceRange: '5to10' }))}>₹5k–₹10k</button>
                                  <button className={`filter-chip ${resFilter.priceRange === 'gt10' ? 'active' : ''}`} onClick={() => setResFilter((f) => ({ ...f, priceRange: 'gt10' }))}>₹10k+</button>
                                </>
                              )}
                            </div>
                            {hasRating && (
                              <div className="d-flex gap-2 ms-auto">
                                <button className={`rating-chip ${resFilter.minRating === 0 ? 'active' : ''}`} onClick={() => setResFilter((f) => ({ ...f, minRating: 0 }))}>All ratings</button>
                                <button className={`rating-chip ${resFilter.minRating === 4 ? 'active' : ''}`} onClick={() => setResFilter((f) => ({ ...f, minRating: 4 }))}>4+</button>
                                <button className={`rating-chip ${resFilter.minRating === 4.5 ? 'active' : ''}`} onClick={() => setResFilter((f) => ({ ...f, minRating: 4.5 }))}>4.5+</button>
                                <button className={`rating-chip ${resFilter.minRating === 5 ? 'active' : ''}`} onClick={() => setResFilter((f) => ({ ...f, minRating: 5 }))}>5</button>
                              </div>
                            )}
                          </div>
                        )
                      })()}

                      <div ref={gridRef} className="result-grid">
                        {m.results
                          ?.filter((r) => { const a = (m.results||[]); const s = new Set(a.map((x)=> (x.type||'').toLowerCase().includes('eatery')?'eatery': (x.type||'').toLowerCase().includes('product')?'attraction_product': (x.type||'').toLowerCase().includes('attraction')?'attraction': null).filter(Boolean)); const showType = s.has('eatery') && s.has('attraction') && s.has('attraction_product'); return showType ? (resFilter.type === 'all' ? true : (r.type || '').toLowerCase().includes(resFilter.type)) : true })
                          ?.filter((r) => { const has = (m.results||[]).some((x)=> parseFloat(x.rating || '0') > 0); return has ? (parseFloat(r.rating || '0') >= resFilter.minRating) : true })
                          ?.filter((r) => { const has = (m.results||[]).some((x)=> Number.isFinite(x.numericPrice) || Number.isFinite(priceToNumber(x.price))); if (!has) return true; const p = Number.isFinite(r.numericPrice) ? r.numericPrice : priceToNumber(r.price); if (resFilter.priceRange === 'all') return true; if (!Number.isFinite(p)) return false; if (resFilter.priceRange === 'lt2k') return p < 2000; if (resFilter.priceRange === '2to5') return p >= 2000 && p <= 5000; if (resFilter.priceRange === '5to10') return p > 5000 && p <= 10000; if (resFilter.priceRange === 'gt10') return p > 10000; return true })
                          ?.map((r) => {
                            const rating = parseFloat(r.rating || '0')
                            const type = (r.type || '').toLowerCase()
                            const emblem = type.includes('eatery') ? '🍽️' : type.includes('product') ? '🎁' : '🏝️'
                            return (
                              <div key={r.id} className="trip-card">
                                {r.image ? (
                                  <img src={r.image} alt={r.title} className="trip-img" onLoad={() => scrollToBottom(true)} />
                                ) : <div className="trip-img" style={{ background: '#e5e7eb' }} />}
                                <div className="badge rating">
                                  <StarRow rating={rating} />
                                  <span style={{ marginLeft: 6 }}>{Number.isFinite(rating) && rating > 0 ? rating.toFixed(1) : 'N/A'}</span>
                                </div>
                                <div className="badge type">{emblem}</div>
                                {Number.isFinite(r.numericPrice) ? (
                                  <div className="badge price">₹ {Math.round(r.numericPrice).toLocaleString('en-IN')}</div>
                                ) : null}
                                <div className="overlay">
                                  <div className="overlay-title">{r.title}</div>
                                  {r.location ? <div className="overlay-desc">{r.location}</div> : null}
                                  {r.description ? <div className="overlay-desc">{r.description}</div> : null}
                                </div>
                              </div>
                            )
                          })}
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {typing && (
                <div className="msg bot">
                  <div className="avatar"><img src={botAvatar} alt="Chatbot Logo" className="w-100 h-100 object-fit-cover" /></div>
                  <div className="bubble">
                    <span className="typing" aria-label="Bot is typing">
                      <span className="dot"></span>
                      <span className="dot"></span>
                      <span className="dot"></span>
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="footer">
              <div className="footer-top">
                <div className="suggest"><button>Quick suggestions</button></div>
              </div>
              <div className="composer">
                <div className="rowx">
                  <button className="icon-round" title="Click a monument picture for details." aria-label="Click a monument picture for details.">
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M10 18v-7"></path>
                      <path d="M11.12 2.198a2 2 0 0 1 1.76.006l7.866 3.847c.476.233.31.949-.22.949H3.474c-.53 0-.695-.716-.22-.949z"></path>
                      <path d="M14 18v-7"></path>
                      <path d="M18 18v-7"></path>
                      <path d="M3 22h18"></path>
                      <path d="M6 18v-7"></path>
                    </svg>
                  </button>

                  <div className="input-wrap">
                    <input
                      type="text"
                      placeholder="Type your travel question here..."
                      className="field"
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={handleKeyDown}
                      aria-label="Message input"
                    />
                    <button className="btn-mic" title="Voice input" aria-label="Voice input">
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
                        <line x1="12" x2="12" y1="19" y2="22"></line>
                      </svg>
                    </button>
                    <button className="btn-send" title="Send message" aria-label="Send message" onClick={handleSend} disabled={!input.trim()}>
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"></path>
                        <path d="m21.854 2.147-10.94 10.939"></path>
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
