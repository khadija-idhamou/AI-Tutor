
"use client"

import { useState, useCallback, useEffect } from "react"
import { MessageList } from "./message-list"
import { ChatInput } from "./chat-input"
import { ErrorBoundary } from "./error-boundary"

interface Source {
  source_id: string
  file_id: number
  filename: string
  page_number: number | null
}

interface Message {
  id: string
  role: "user" | "assistant"
  content: string
  timestamp: string
  sources?: Source[]
}

interface ChatContainerProps {
  sessionId: string
  initialMessages: Message[]
}

export function ChatContainer({
  sessionId,
  initialMessages,
}: ChatContainerProps) {
  const [messages, setMessages] = useState<Message[]>(initialMessages)

  // Synchroniser les messages lorsque la conversation change
  useEffect(() => {
    setMessages(initialMessages)
  }, [initialMessages])

  // Ajouter un message sans créer de doublon
  const addMessage = useCallback((message: Message) => {
    setMessages((previousMessages) => {
      if (previousMessages.some((item) => item.id === message.id)) {
        return previousMessages
      }

      return [...previousMessages, message]
    })
  }, [])

  return (
    <ErrorBoundary>
      <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">

        {/* Messages area */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="w-full px-6 py-6 md:px-10 md:py-8">
            <MessageList messages={messages} />
          </div>
        </div>

        {/* Input area */}
        <div className="w-full shrink-0 border-t border-border bg-background">
          <div className="w-full px-6 py-4 md:px-10">
            <ChatInput
              sessionId={sessionId}
              currentMessages={messages}
              onMessagesUpdate={setMessages}
              onAddMessage={addMessage}
            />
          </div>
        </div>

      </div>
    </ErrorBoundary>
  )
}
