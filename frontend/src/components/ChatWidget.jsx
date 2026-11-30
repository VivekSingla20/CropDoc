import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Mic, MessageCircle, Send, Trash2, Volume2, X } from 'lucide-react'
import { chat as chatApi } from '../api/endpoints'
import { readableError } from '../api/client'
import { useChatPageContext } from '../context/ChatContext'

/**
 * Floating assistant, available in English, Hindi and Punjabi.
 *
 * Shown only where it helps (see SHOWN_ON): scan results, disease pages, fields, weather,
 * outbreaks and the dashboard. It is hidden on sign-in, profile and the history list.
 */
const SHOWN_ON = ['/detect', '/dashboard', '/history/', '/fields', '/outbreaks', '/weather', '/treatments']

const LANGS = [
  { code: 'en', label: 'EN', name: 'English', speech: 'en-IN' },
  { code: 'hi', label: 'हिं', name: 'हिन्दी', speech: 'hi-IN' },
  { code: 'pa', label: 'ਪੰ', name: 'ਪੰਜਾਬੀ', speech: 'pa-IN' },
]

const UI = {
  en: {
    title: 'CropDoc Assistant',
    open: 'Ask CropDoc',
    close: 'Close chat',
    placeholder: 'Ask about a disease, spray or weather…',
    send: 'Send',
    mic: 'Speak',
    listening: 'Listening…',
    listen: 'Listen',
    clear: 'Clear chat',
    thinking: 'Thinking…',
    welcome:
      'Hello! I can help with crop diseases, sprays, weather risk and how to use CropDoc. Ask a question or tap an example below.',
    aboutScan: 'I can see your current result. Ask me anything about it.',
    ai: 'AI answers',
    kb: 'From knowledge base',
    note: 'Decision support only. Confirm with your agriculture officer.',
    starters: ['Tomato late blight treatment', 'Potato early blight prevention', 'Maize common rust symptoms'],
  },
  hi: {
    title: 'CropDoc सहायक',
    open: 'CropDoc से पूछें',
    close: 'चैट बंद करें',
    placeholder: 'रोग, स्प्रे या मौसम के बारे में पूछें…',
    send: 'भेजें',
    mic: 'बोलें',
    listening: 'सुन रहा हूँ…',
    listen: 'सुनें',
    clear: 'चैट साफ़ करें',
    thinking: 'सोच रहा हूँ…',
    welcome:
      'नमस्ते! मैं फसल रोग, स्प्रे, मौसम के जोखिम और CropDoc के इस्तेमाल में मदद कर सकता हूँ। सवाल पूछें या नीचे दिया उदाहरण चुनें।',
    aboutScan: 'मैं आपका मौजूदा नतीजा देख सकता हूँ। इसके बारे में कुछ भी पूछें।',
    ai: 'AI जवाब',
    kb: 'ज्ञान-भंडार से',
    note: 'यह केवल सहायता है। अपने कृषि अधिकारी से पुष्टि करें।',
    starters: ['टमाटर पछेती झुलसा का इलाज', 'आलू अगेती झुलसा की रोकथाम', 'मक्का रतुआ के लक्षण'],
  },
  pa: {
    title: 'CropDoc ਸਹਾਇਕ',
    open: 'CropDoc ਨੂੰ ਪੁੱਛੋ',
    close: 'ਚੈਟ ਬੰਦ ਕਰੋ',
    placeholder: 'ਬਿਮਾਰੀ, ਸਪਰੇਅ ਜਾਂ ਮੌਸਮ ਬਾਰੇ ਪੁੱਛੋ…',
    send: 'ਭੇਜੋ',
    mic: 'ਬੋਲੋ',
    listening: 'ਸੁਣ ਰਿਹਾ ਹਾਂ…',
    listen: 'ਸੁਣੋ',
    clear: 'ਚੈਟ ਸਾਫ਼ ਕਰੋ',
    thinking: 'ਸੋਚ ਰਿਹਾ ਹਾਂ…',
    welcome:
      'ਸਤ ਸ੍ਰੀ ਅਕਾਲ! ਮੈਂ ਫ਼ਸਲੀ ਬਿਮਾਰੀਆਂ, ਸਪਰੇਅ, ਮੌਸਮ ਦੇ ਖ਼ਤਰੇ ਅਤੇ CropDoc ਵਰਤਣ ਵਿੱਚ ਮਦਦ ਕਰ ਸਕਦਾ ਹਾਂ। ਸਵਾਲ ਪੁੱਛੋ ਜਾਂ ਹੇਠਾਂ ਦਿੱਤੀ ਮਿਸਾਲ ਚੁਣੋ।',
    aboutScan: 'ਮੈਂ ਤੁਹਾਡਾ ਮੌਜੂਦਾ ਨਤੀਜਾ ਵੇਖ ਸਕਦਾ ਹਾਂ। ਇਸ ਬਾਰੇ ਕੁਝ ਵੀ ਪੁੱਛੋ।',
    ai: 'AI ਜਵਾਬ',
    kb: 'ਗਿਆਨ-ਭੰਡਾਰ ਤੋਂ',
    note: 'ਇਹ ਸਿਰਫ਼ ਸਹਾਇਤਾ ਹੈ। ਆਪਣੇ ਖੇਤੀਬਾੜੀ ਅਫ਼ਸਰ ਤੋਂ ਪੁਸ਼ਟੀ ਕਰੋ।',
    starters: ['ਟਮਾਟਰ ਪਛੇਤਾ ਝੁਲਸ ਦਾ ਇਲਾਜ', 'ਆਲੂ ਅਗੇਤਾ ਝੁਲਸ ਦੀ ਰੋਕਥਾਮ', 'ਮੱਕੀ ਕੁੰਗੀ ਦੇ ਲੱਛਣ'],
  },
}

const LANG_KEY = 'cropdoc.chat.lang'

function readLang() {
  try {
    const saved = localStorage.getItem(LANG_KEY)
    if (LANGS.some((l) => l.code === saved)) return saved
  } catch {
    /* storage unavailable */
  }
  return 'en'
}

function stripMarkdown(text) {
  return text.replace(/\*\*/g, '').replace(/^[•\-*]\s+/gm, '')
}

/** Render **bold** and keep line breaks; nothing else is interpreted, so replies cannot inject markup. */
function RichText({ text }) {
  return (
    <span className="whitespace-pre-wrap">
      {text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
        part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
      )}
    </span>
  )
}

export default function ChatWidget() {
  const { pathname } = useLocation()
  const { pageContext } = useChatPageContext()
  const [open, setOpen] = useState(false)
  const [lang, setLang] = useState(readLang)
  const [messages, setMessages] = useState([]) // { role, content, mode?, error?, suggestions? }
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const [mode, setMode] = useState(null)
  const endRef = useRef(null)
  const inputRef = useRef(null)
  const recognitionRef = useRef(null)

  const t = UI[lang]
  const visible = SHOWN_ON.some((prefix) => pathname === prefix || pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`))
  const hasContext = Boolean(pageContext.scan_id || pageContext.class_name || pageContext.plot_id)

  const SpeechRecognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window

  // Which engine answers (language model or knowledge base) - fetched the first time the chat opens.
  useEffect(() => {
    if (open && mode === null) chatApi.status().then((s) => setMode(s.mode)).catch(() => setMode('knowledge_base'))
  }, [open, mode])

  useEffect(() => {
    if (open) {
      inputRef.current?.focus()
      endRef.current?.scrollIntoView({ block: 'end' })
    }
  }, [open, messages, busy])

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    if (open) window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // Stop the microphone and any speech when the panel closes or the page changes.
  useEffect(() => {
    if (!open) {
      recognitionRef.current?.stop?.()
      if (canSpeak) window.speechSynthesis.cancel()
    }
  }, [open, canSpeak])

  const changeLang = (code) => {
    setLang(code)
    try {
      localStorage.setItem(LANG_KEY, code)
    } catch {
      /* ignore */
    }
  }

  const send = useCallback(
    async (raw) => {
      const message = (raw ?? input).trim()
      if (!message || busy) return
      const history = messages
        .filter((m) => !m.error)
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }))
      setMessages((prev) => [...prev, { role: 'user', content: message }])
      setInput('')
      setBusy(true)
      try {
        const reply = await chatApi.send({
          message,
          language: lang,
          history,
          scan_id: pageContext.scan_id || undefined,
          plot_id: pageContext.plot_id || undefined,
          class_name: pageContext.class_name || undefined,
          severity_level: pageContext.severity_level || undefined,
          trust_verdict: pageContext.trust_verdict || undefined,
          page: pathname.split('/')[1] || undefined,
        })
        setMode(reply.mode)
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: reply.reply, mode: reply.mode, suggestions: reply.suggestions, lang: reply.language },
        ])
      } catch (error) {
        setMessages((prev) => [...prev, { role: 'assistant', content: readableError(error), error: true }])
      } finally {
        setBusy(false)
      }
    },
    [input, busy, messages, lang, pageContext, pathname],
  )

  const startListening = () => {
    if (!SpeechRecognition || listening) return
    const recognition = new SpeechRecognition()
    recognition.lang = LANGS.find((l) => l.code === lang).speech
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    recognition.onresult = (event) => setInput(event.results[0][0].transcript)
    recognition.onend = () => setListening(false)
    recognition.onerror = () => setListening(false)
    recognitionRef.current = recognition
    setListening(true)
    recognition.start()
  }

  const speak = (message) => {
    if (!canSpeak) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(stripMarkdown(message.content))
    utterance.lang = LANGS.find((l) => l.code === (message.lang || lang)).speech
    window.speechSynthesis.speak(utterance)
  }

  if (!visible) return null

  const lastSuggestions = [...messages].reverse().find((m) => m.role === 'assistant')?.suggestions || []
  const hasUserMessage = messages.some((m) => m.role === 'user')
  const chips = hasUserMessage ? lastSuggestions : t.starters

  return (
    <div className="no-print">
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full bg-gradient-to-br from-leaf-600 to-leaf-800 px-4 py-3 text-sm font-semibold text-white shadow-lg transition hover:shadow-xl focus:outline-none focus-visible:ring-4 focus-visible:ring-leaf-300"
          aria-label={t.open}
        >
          <MessageCircle className="h-5 w-5" aria-hidden="true" />
          <span className="hidden sm:inline">{t.open}</span>
        </button>
      )}

      {open && (
        <section
          role="dialog"
          aria-label={t.title}
          lang={lang}
          style={{ fontFamily: "'Noto Sans Devanagari','Noto Sans Gurmukhi',Inter,system-ui,sans-serif" }}
          className="fixed inset-x-3 bottom-3 z-50 flex h-[min(75vh,620px)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[400px]"
        >
          <header className="flex items-center justify-between gap-2 bg-gradient-to-br from-leaf-700 to-leaf-900 px-4 py-3 text-white">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{t.title}</p>
              {mode && (
                <p className="text-[11px] text-leaf-100">{mode === 'llm' ? t.ai : t.kb}</p>
              )}
            </div>
            <div className="flex items-center gap-1">
              <div className="flex rounded-lg bg-white/15 p-0.5" role="group" aria-label="Language">
                {LANGS.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => changeLang(l.code)}
                    title={l.name}
                    aria-pressed={lang === l.code}
                    className={`rounded-md px-2 py-1 text-xs font-semibold ${
                      lang === l.code ? 'bg-white text-leaf-800' : 'text-white hover:bg-white/20'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  className="rounded-lg p-1.5 hover:bg-white/20"
                  aria-label={t.clear}
                  title={t.clear}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-1.5 hover:bg-white/20" aria-label={t.close}>
                <X className="h-5 w-5" />
              </button>
            </div>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 px-3 py-3" aria-live="polite">
            <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-3 py-2 text-sm text-slate-800 shadow-sm">
              {t.welcome}
              {hasContext && <p className="mt-1 text-leaf-700">{t.aboutScan}</p>}
            </div>

            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow-sm ${
                    m.role === 'user'
                      ? 'rounded-tr-sm bg-leaf-600 text-white'
                      : m.error
                        ? 'rounded-tl-sm border border-red-200 bg-red-50 text-red-800'
                        : 'rounded-tl-sm bg-white text-slate-800'
                  }`}
                >
                  <RichText text={m.content} />
                  {m.role === 'assistant' && !m.error && canSpeak && (
                    <button
                      type="button"
                      onClick={() => speak(m)}
                      className="mt-1 flex items-center gap-1 text-xs font-medium text-leaf-700 hover:underline"
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" /> {t.listen}
                    </button>
                  )}
                </div>
              </div>
            ))}

            {busy && (
              <div className="max-w-[60%] rounded-2xl rounded-tl-sm bg-white px-3 py-2 text-sm text-slate-500 shadow-sm">
                {t.thinking}
              </div>
            )}

            {!busy && chips.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {chips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => send(chip)}
                    className="rounded-full border border-leaf-200 bg-white px-3 py-1.5 text-xs font-medium text-leaf-800 hover:bg-leaf-50"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form
            className="border-t border-slate-200 bg-white p-2"
            onSubmit={(e) => {
              e.preventDefault()
              send()
            }}
          >
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                maxLength={1000}
                placeholder={listening ? t.listening : t.placeholder}
                className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-leaf-500 focus:outline-none focus:ring-2 focus:ring-leaf-200"
                aria-label={t.placeholder}
              />
              {SpeechRecognition && (
                <button
                  type="button"
                  onClick={startListening}
                  className={`rounded-xl p-2.5 ${listening ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
                  aria-label={t.mic}
                  title={t.mic}
                >
                  <Mic className="h-4 w-4" />
                </button>
              )}
              <button
                type="submit"
                disabled={busy || !input.trim()}
                className="rounded-xl bg-leaf-600 p-2.5 text-white hover:bg-leaf-700 disabled:opacity-50"
                aria-label={t.send}
                title={t.send}
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 px-1 text-[11px] leading-snug text-slate-500">{t.note}</p>
          </form>
        </section>
      )}
    </div>
  )
}
