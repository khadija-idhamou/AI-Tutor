
"use client"

import { useState, useRef, useEffect, type KeyboardEvent } from "react"
import {
  Send,
  Paperclip,
  BrainCircuit,
  Loader2,
} from "lucide-react"

import { FileUpload } from "./file-upload"
import { MindmapViewer } from "./mindmap-viewer"
import { useToast } from "@/hooks/use-toast"
import type { Source } from "./chat-message"

interface Message {
  id: string
  role: "user" | "assistant"
  content: string
  timestamp: string
  sources?: Source[]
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

  // Mind Map states
  const [isMindmapLoading, setIsMindmapLoading] = useState(false)
  const [mindmapCode, setMindmapCode] = useState("")
  const [isMindmapVisible, setIsMindmapVisible] = useState(true)

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const { toast } = useToast()

  // Backend URL
  const API_URL =
    process.env.BACKEND_API_URL|| "http://127.0.0.1:8000"

  // -----------------------------------------
  // LOAD SAVED MIND MAP
  // -----------------------------------------

  useEffect(() => {
    let cancelled = false

    const loadSavedMindmap = async () => {
      const token = localStorage.getItem("token")

      if (!token) {
        return
      }

      try {
        const response = await fetch(
          `${API_URL}/api/v1/mindmap/${sessionId}`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
          }
        )

        if (!response.ok) {
          const errorText = await response.text()
          throw new Error(
            `Failed to load saved Mind Map (${response.status}): ${errorText}`
          )
        }

        const data = await response.json()

        if (cancelled) return

        if (data.mindmap && typeof data.mindmap === "string") {
          setMindmapCode(data.mindmap)

          // La carte est chargée mais reste masquée.
          // L'utilisateur peut cliquer sur Show Mind Map.
          setIsMindmapVisible(false)

          console.log("Saved Mind Map loaded successfully.")
        } else {
          setMindmapCode("")
          setIsMindmapVisible(false)

          console.log("No saved Mind Map for this conversation.")
        }

      } catch (error) {
        if (cancelled) return

        console.error("Error loading saved Mind Map:", error)
      }
    }

    // Réinitialiser l'ancienne carte lors du changement de conversation.
    setMindmapCode("")
    setIsMindmapVisible(false)

    loadSavedMindmap()

    return () => {
      cancelled = true
    }
  }, [sessionId, API_URL])

  // -----------------------------------------
  // SEND CHAT MESSAGE
  // -----------------------------------------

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

    const messagesWithUser = [
      ...currentMessages.filter((message) => message.id !== "loading"),
      userMessage,
    ]

    setInput("")
    setIsLoading(true)

    const loadingMessage: Message = {
      id: "loading",
      role: "assistant",
      content: "...",
      timestamp: new Date().toISOString(),
    }

    onMessagesUpdate([...messagesWithUser, loadingMessage])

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

        console.error("CHAT API ERROR:", response.status, errorText)

        throw new Error(
          `Failed to send message (${response.status}): ${errorText.slice(0, 300)}`
        )
      }

      const data = await response.json()

      console.log("Complete API response:", data)

      if (!data.ai_message?.content) {
        throw new Error("The backend did not return an AI response.")
      }

      const receivedSources: Source[] = Array.isArray(data.sources)
        ? data.sources.filter(
            (source: any) =>
              source &&
              typeof source.source_id === "string" &&
              typeof source.filename === "string" &&
              (
                typeof source.page_number === "number" ||
                source.page_number === null
              )
          )
        : []

      console.log("Sources received:", receivedSources)

      const aiMessage: Message = {
        id: String(data.ai_message.id),
        role: "assistant",
        content: data.ai_message.content,
        timestamp:
          data.ai_message.created_at || new Date().toISOString(),
        sources: receivedSources,
      }

      onMessagesUpdate([...messagesWithUser, aiMessage])

      toast({
        title: "Message sent",
        description: "Your question has been sent to the AI Tutor.",
      })

    } catch (error) {
      console.error("Error sending message:", error)

      onMessagesUpdate(messagesWithUser)

      toast({
        title: "Failed to send message",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      })

    } finally {
      setIsLoading(false)
      textareaRef.current?.focus()
    }
  }

  // -----------------------------------------
  // GENERATE MIND MAP
  // -----------------------------------------

  const handleGenerateMindmap = async () => {
    const topic = input.trim()

    if (!topic) {
      toast({
        title: "Topic required",
        description: "Enter a topic before generating the mind map.",
        variant: "destructive",
      })
      return
    }

    const token = localStorage.getItem("token")

    if (!token) {
      toast({
        title: "Not authenticated",
        description: "Please log in first.",
        variant: "destructive",
      })
      return
    }

    setIsMindmapLoading(true)

    try {
      const url = `${API_URL}/api/v1/mindmap/${sessionId}`

      console.log("Mind Map request URL:", url)

      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ topic }),
      })

      const responseText = await response.text()

      console.log("Mind Map HTTP status:", response.status)
      console.log("Mind Map response:", responseText)

      let data: any

      try {
        data = JSON.parse(responseText)
      } catch {
        throw new Error(
          `Invalid server response. HTTP ${response.status}. Check that FastAPI is running on port 8000.`
        )
      }

      if (!response.ok) {
        throw new Error(
          data.detail || `HTTP error ${response.status}`
        )
      }

      if (!data.mindmap || typeof data.mindmap !== "string") {
        throw new Error("The backend returned an empty mind map.")
      }

      // Afficher la nouvelle carte générée.
      setMindmapCode(data.mindmap)
      setIsMindmapVisible(true)

      toast({
        title: "Mind Map generated",
        description: "Your Mind Map has been generated and saved.",
      })

    } catch (error) {
      console.error("Mind Map error:", error)

      toast({
        title: "Mind Map generation failed",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      })

    } finally {
      setIsMindmapLoading(false)
    }
  }

  // -----------------------------------------
  // KEYBOARD
  // -----------------------------------------

  const handleKeyDown = (
    event: KeyboardEvent<HTMLTextAreaElement>
  ) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault()
      handleSend()
    }
  }

  // -----------------------------------------
  // UI
  // -----------------------------------------

  return (
    <div className="w-full border-t border-border bg-card">

      {/* FILE UPLOAD */}
      {showFileUpload && (
        <div className="w-full border-b border-border p-4">
          <div className="w-full">
            <FileUpload
              sessionId={sessionId}
              onAddMessage={onAddMessage}
            />
          </div>
        </div>
      )}

      {/* MIND MAP DISPLAY */}
      {/* MIND MAP DISPLAY */}
{mindmapCode && (
  <div className="w-full border-b border-border p-4">

    {isMindmapVisible ? (
      <>
        <div className="w-full max-h-[600px] overflow-auto rounded-lg border border-border bg-background p-3">
          <MindmapViewer chart={mindmapCode} />
        </div>

        <button
          type="button"
          onClick={() => setIsMindmapVisible(false)}
          className="mt-3 text-sm text-muted-foreground hover:text-foreground"
        >
          Close Mind Map
        </button>
      </>
    ) : (
      <button
        type="button"
        onClick={() => setIsMindmapVisible(true)}
        className="text-sm text-primary hover:underline"
      >
        <BrainCircuit className="inline h-4 w-4 mr-2" />
        Show Mind Map
      </button>
    )}

  </div>
)}

      {/* CHAT INPUT */}
      <div className="w-full p-4">
        <div className="w-full">

          <div className="flex w-full items-center gap-3">

            {/* ATTACH FILE */}
            <button
              type="button"
              onClick={() =>
                setShowFileUpload((previous) => !previous)
              }
              className={`flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-lg border border-input transition-all hover:bg-muted ${
                showFileUpload ? "bg-muted" : ""
              }`}
              aria-label="Attach a file"
              title="Attach a file"
            >
              <Paperclip className="h-5 w-5 text-muted-foreground" />
            </button>

            {/* GENERATE MIND MAP */}
            <button
              type="button"
              onClick={handleGenerateMindmap}
              disabled={
                !input.trim() ||
                isMindmapLoading ||
                isLoading
              }
              className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-lg border border-input transition-all hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
              aria-label="Generate Mind Map"
              title="Generate Mind Map"
            >
              {isMindmapLoading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <BrainCircuit className="h-5 w-5 text-primary" />
              )}
            </button>

            {/* TEXTAREA */}
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(event) =>
                setInput(event.target.value)
              }
              onKeyDown={handleKeyDown}
              placeholder="Ask your AI Tutor anything..."
              className="min-h-[52px] max-h-32 min-w-0 flex-1 resize-none rounded-lg border border-input bg-background px-4 py-3 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              disabled={isLoading}
              rows={1}
            />

            {/* SEND MESSAGE */}
            <button
              type="button"
              onClick={handleSend}
              disabled={!input.trim() || isLoading}
              className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground transition-all hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
              aria-label="Send message"
              title="Send message"
            >
              <Send className="h-5 w-5" />
            </button>

          </div>

          <p className="mt-2 text-center text-xs text-muted-foreground">
            Enter to send, Shift + Enter for a new line.
            Click the Brain icon to generate a Mind Map.
          </p>

        </div>
      </div>

    </div>
  )
}
