
"use client"

import { useState, useRef, type KeyboardEvent } from "react"
import { Send, Paperclip } from "lucide-react"
import { FileUpload } from "./file-upload"
import { useToast } from "@/hooks/use-toast"

interface Message {
  id: string
  role: "user" | "assistant"
  content: string
  timestamp: string
}

interface ChatInputProps {
  sessionId: string
  onMessagesUpdate: (messages: Message[]) => void
  currentMessages: Message[]
  onAddMessage: (message: Message) => void
}

export function ChatInput({
  sessionId,
  onMessagesUpdate,
  currentMessages,
  onAddMessage,
}: ChatInputProps) {
  const [input, setInput] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [showFileUpload, setShowFileUpload] = useState(false)

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const { toast } = useToast()

  const handleSend = async () => {
    const messageContent = input.trim()

    if (!messageContent || isLoading) return

    const token = localStorage.getItem("token")

    if (!token) {
      toast({
        title: "Not authenticated",
        description: "Please log in first.",
        variant: "destructive",
      })
      return
    }

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: "user",
      content: messageContent,
      timestamp: new Date().toISOString(),
    }

    // Add the user's message without losing existing messages.
    const messagesWithUser = [
      ...currentMessages,
      userMessage,
    ]

    setInput("")
    onMessagesUpdate(messagesWithUser)
    setIsLoading(true)

    // Temporary loading message.
    const loadingMessage: Message = {
      id: "loading",
      role: "assistant",
      content: "...",
      timestamp: new Date().toISOString(),
    }

    onMessagesUpdate([
      ...messagesWithUser,
      loadingMessage,
    ])

    try {
      const response = await fetch(
        `/api/v1/chats/${sessionId}/messages`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            content: messageContent,
          }),
        }
      )

      if (!response.ok) {
        const errorText = await response.text()

        console.error(
          "Chat API error:",
          response.status,
          errorText
        )

        throw new Error(
          `Failed to send message: ${response.status}`
        )
      }

      const data = await response.json()

      if (!data.ai_message?.content) {
        throw new Error(
          "The backend did not return an AI response."
        )
      }

      const aiMessage: Message = {
        id: String(data.ai_message.id),
        role: "assistant",
        content: data.ai_message.content,
        timestamp:
          data.ai_message.created_at ||
          new Date().toISOString(),
      }

      // Remove the loading message and add the real AI response.
      // Use the latest state to preserve messages added meanwhile.
      onMessagesUpdate([
        ...currentMessages.filter(
          (message) => message.id !== "loading"
        ),
        userMessage,
        aiMessage,
      ])

      toast({
        title: "Message sent",
        description: "Your question has been sent to the AI Tutor.",
      })

    } catch (error) {
      console.error("Error sending message:", error)

      // Remove the loading message but keep the user's message.
      onMessagesUpdate([
        ...currentMessages.filter(
          (message) => message.id !== "loading"
        ),
        userMessage,
      ])

      toast({
        title: "Failed to send message",
        description:
          error instanceof Error
            ? error.message
            : "Please try again.",
        variant: "destructive",
      })

    } finally {
      setIsLoading(false)
      textareaRef.current?.focus()
    }
  }

  const handleKeyDown = (
    event: KeyboardEvent<HTMLTextAreaElement>
  ) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault()
      handleSend()
    }
  }

  return (
    <div className="border-t border-border bg-card">

      {/* File upload section */}
      {showFileUpload && (
        <div className="border-b border-border p-4">
          <div className="mx-auto max-w-3xl">

            <FileUpload
              sessionId={sessionId}
              onAddMessage={onAddMessage}
            />

          </div>
        </div>
      )}

      {/* Chat input section */}
      <div className="p-4">
        <div className="mx-auto max-w-3xl">

          <div className="flex gap-2">

            {/* Attachment button */}
            <button
              type="button"
              onClick={() =>
                setShowFileUpload((previous) => !previous)
              }
              className={`flex h-[52px] w-[52px] items-center justify-center rounded-lg border border-input hover:bg-muted transition-all ${
                showFileUpload ? "bg-muted" : ""
              }`}
              aria-label="Attach a file"
            >
              <Paperclip className="h-5 w-5 text-muted-foreground" />
            </button>

            {/* Message textarea */}
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(event) =>
                setInput(event.target.value)
              }
              onKeyDown={handleKeyDown}
              placeholder="Ask your AI Tutor anything..."
              className="min-h-[52px] max-h-32 flex-1 resize-none rounded-lg border border-input bg-background px-4 py-3 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring transition-all"
              disabled={isLoading}
              rows={1}
            />

            {/* Send button */}
            <button
              type="button"
              onClick={handleSend}
              disabled={!input.trim() || isLoading}
              className="flex h-[52px] w-[52px] items-center justify-center rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              aria-label="Send message"
            >
              <Send className="h-5 w-5" />
            </button>

          </div>

          <p className="mt-2 text-xs text-muted-foreground text-center">
            Press Enter to send, Shift + Enter for new line
          </p>

        </div>
      </div>
    </div>
  )
}
