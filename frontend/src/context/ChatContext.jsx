import { createContext, useContext, useEffect, useMemo, useState } from 'react'

/**
 * Lets any page tell the chatbot what the farmer is looking at (a scan, a field, a disease)
 * so the assistant answers about *that* instead of asking again.
 *
 *   useChatPage({ scan_id, class_name, severity_level })   // Detect / Scan detail
 *   useChatPage({ plot_id })                               // Field detail
 *   useChatPage({ class_name })                            // Disease detail
 */
const ChatPageContext = createContext({ pageContext: {}, setPageContext: () => {} })

export function ChatProvider({ children }) {
  const [pageContext, setPageContext] = useState({})
  const value = useMemo(() => ({ pageContext, setPageContext }), [pageContext])
  return <ChatPageContext.Provider value={value}>{children}</ChatPageContext.Provider>
}

export function useChatPageContext() {
  return useContext(ChatPageContext)
}

/** Register what this page shows. Pass null/undefined while nothing is loaded yet. */
export function useChatPage(context) {
  const { setPageContext } = useContext(ChatPageContext)
  // Compare by value so a new object every render does not retrigger the effect.
  const key = context ? JSON.stringify(context) : ''
  useEffect(() => {
    setPageContext(key ? JSON.parse(key) : {})
    return () => setPageContext({})
  }, [key, setPageContext])
}
