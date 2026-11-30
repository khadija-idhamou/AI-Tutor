
"use client"

import { cn } from "@/lib/utils"
import { Loader2, FileText } from "lucide-react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"

export interface Source {
  source_id: string
  file_id: number
  filename: string
  page_number: number | null
}

interface ChatMessageProps {
  role: "user" | "assistant"
  content: string
  timestamp: string
  sources?: Source[]
}

export function ChatMessage({
  role,
  content,
  timestamp,
  sources = [],
}: ChatMessageProps) {
  const isUser = role === "user"
  const isLoading = content === "..."

  const formatTime = (isoString: string) => {
    const date = new Date(isoString)

    if (isNaN(date.getTime())) return ""

    return date.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
  }

  // Replace [S1], [S2] and 【S1】 with temporary Markdown links.
  const formattedContent = content
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(
      /\[(S\d+)\]|【(S\d+)】/g,
      (match, firstId, secondId) => {
        const sourceId = firstId || secondId

        const source = sources.find(
          (item) => item.source_id === sourceId
        )

        // Keep the original citation if its source is unavailable.
        if (!source) return match

        const label =
          source.page_number !== null
            ? `Page ${source.page_number}`
            : source.filename

        return `[${label}](https://citation.local/${sourceId})`
      }
    )

  return (
    <div
      className={cn(
        "flex w-full min-w-0",
        isUser ? "justify-end" : "justify-start"
      )}
    >
      <div
        className={cn(
          "flex min-w-0 flex-col gap-2",
          isUser
            ? "w-fit max-w-[85%] items-end"
            : "w-full max-w-full items-start"
        )}
      >
        <div
          className={cn(
            "min-w-0 rounded-2xl px-4 py-3 text-sm leading-7 md:px-5 md:py-4 md:text-[15px]",
            isUser
              ? "max-w-full bg-primary text-primary-foreground"
              : "w-full bg-muted text-foreground"
          )}
        >
          {isLoading ? (
            <div className="flex items-center gap-2">
              <Loader2
                className="h-4 w-4 animate-spin"
                aria-hidden="true"
              />
              <span>Thinking...</span>
            </div>
          ) : isUser ? (
            <p className="whitespace-pre-wrap break-words">
              {content}
            </p>
          ) : (
            <div className="min-w-0 break-words">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  h1: ({ children }) => (
                    <h1 className="mb-4 mt-2 border-b border-border pb-3 text-xl font-bold leading-tight md:text-2xl">
                      {children}
                    </h1>
                  ),

                  h2: ({ children }) => (
                    <h2 className="mb-3 mt-6 text-lg font-bold leading-snug text-foreground md:text-xl">
                      {children}
                    </h2>
                  ),

                  h3: ({ children }) => (
                    <h3 className="mb-2 mt-5 text-base font-semibold md:text-lg">
                      {children}
                    </h3>
                  ),

                  p: ({ children }) => (
                    <p className="mb-4 whitespace-pre-wrap leading-7 last:mb-0">
                      {children}
                    </p>
                  ),

                  strong: ({ children }) => (
                    <strong className="font-bold text-foreground">
                      {children}
                    </strong>
                  ),

                  em: ({ children }) => (
                    <em className="italic">{children}</em>
                  ),

                  ul: ({ children }) => (
                    <ul className="mb-4 ml-5 list-disc space-y-2">
                      {children}
                    </ul>
                  ),

                  ol: ({ children }) => (
                    <ol className="mb-4 ml-5 list-decimal space-y-2">
                      {children}
                    </ol>
                  ),

                  li: ({ children }) => (
                    <li className="pl-1 leading-7">{children}</li>
                  ),

                  blockquote: ({ children }) => (
                    <blockquote className="my-4 border-l-4 border-primary/50 bg-background/50 px-4 py-2 italic">
                      {children}
                    </blockquote>
                  ),

                  hr: () => <hr className="my-5 border-border" />,

                  table: ({ children }) => (
                    <div className="my-5 w-full overflow-x-auto rounded-lg border border-border">
                      <table className="w-full min-w-[500px] border-collapse text-left text-sm">
                        {children}
                      </table>
                    </div>
                  ),

                  thead: ({ children }) => (
                    <thead className="bg-background">{children}</thead>
                  ),

                  th: ({ children }) => (
                    <th className="border-b border-border px-4 py-3 text-left font-semibold">
                      {children}
                    </th>
                  ),

                  td: ({ children }) => (
                    <td className="border-b border-border px-4 py-3 align-top leading-6">
                      {children}
                    </td>
                  ),

                  tr: ({ children }) => (
                    <tr className="even:bg-background/40">
                      {children}
                    </tr>
                  ),

                  code: ({ children, className }) => (
                    <code
                      className={cn(
                        "rounded bg-background/70 px-1.5 py-0.5 font-mono text-[0.9em]",
                        className
                      )}
                    >
                      {children}
                    </code>
                  ),

                  pre: ({ children }) => (
                    <pre className="my-4 overflow-x-auto rounded-lg bg-background p-4 text-sm leading-6">
                      {children}
                    </pre>
                  ),

                  // Display internal citation links as page badges.
                  a: ({ href, children }) => {
                    if (href?.startsWith("https://citation.local/")) {
                      const sourceId = href.split("/").pop()

                      const source = sources.find(
                        (item) => item.source_id === sourceId
                      )

                      if (!source) {
                        return <>{children}</>
                      }

                      return (
                        <span
                          title={source.filename}
                          className="mx-1 inline-flex items-center gap-1 rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary align-middle"
                        >
                          <FileText className="h-3 w-3" />
                          {children}
                        </span>
                      )
                    }

                    return (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary underline"
                      >
                        {children}
                      </a>
                    )
                  },
                }}
              >
                {formattedContent}
              </ReactMarkdown>
            </div>
          )}
        </div>

        {!isLoading && (
          <span
            className="px-2 text-xs text-muted-foreground"
            aria-label={`Message sent at ${formatTime(timestamp)}`}
          >
            {formatTime(timestamp)}
          </span>
        )}
      </div>
    </div>
  )
}
