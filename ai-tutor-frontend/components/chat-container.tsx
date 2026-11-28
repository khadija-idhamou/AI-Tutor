
"use client"

import { useState, useCallback, useEffect } from "react"
import { MessageList } from "./message-list"
import { ChatInput } from "./chat-input"
import { ErrorBoundary } from "./error-boundary"

interface Message {
  id: string
  role: "user" | "assistant"
  content: string
  timestamp: string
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

  // Synchronize messages when the conversation changes
  useEffect(() => {
    setMessages(initialMessages)
  }, [initialMessages])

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
          <div className="mx-auto w-full max-w-3xl px-4 py-6 md:px-6 md:py-8">
            <MessageList messages={messages} />
          </div>
        </div>

        {/* Input area */}
        <div className="w-full shrink-0 bg-background">
          <div className="mx-auto w-full max-w-3xl px-4 pb-4 pt-3 md:px-6">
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
