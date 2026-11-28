
"use client"

import {
  useState,
  useRef,
  type DragEvent,
  type ChangeEvent,
} from "react"

import {
  Upload,
  CheckCircle2,
  XCircle,
  Loader2,
  X,
  Sparkles,
} from "lucide-react"

import { useToast } from "@/hooks/use-toast"

type SummaryLength = "short" | "medium" | "detailed"
type SummaryStyle = "paragraph" | "bullet_points" | "faq"

interface Message {
  id: string
  role: "user" | "assistant"
  content: string
  timestamp: string
}

interface UploadedFile {
  localId: string
  id: string
  name: string
  size: number
  type: string
  status: "uploading" | "summarizing" | "success" | "error"
  progress: number
  summaryError?: string
}

interface FileUploadProps {
  sessionId: string
  onAddMessage: (message: Message) => void
}

export function FileUpload({
  sessionId,
  onAddMessage,
}: FileUploadProps) {
  const [files, setFiles] = useState<UploadedFile[]>([])
  const [isDragging, setIsDragging] = useState(false)

  const [length, setLength] = useState<SummaryLength>("medium")
  const [style, setStyle] = useState<SummaryStyle>("paragraph")

  const fileInputRef = useRef<HTMLInputElement>(null)

  const { toast } = useToast()

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`

    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`
    }

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  const getFileIcon = (type: string) => {
    if (type.includes("pdf")) return "📄"
    if (type.includes("text")) return "📝"
    return "📎"
  }

  // Update file using its permanent local ID.
  const updateFile = (
    localId: string,
    changes: Partial<UploadedFile>
  ) => {
    setFiles((previousFiles) =>
      previousFiles.map((file) =>
        file.localId === localId
          ? { ...file, ...changes }
          : file
      )
    )
  }

  // Generate summary.
  const generateSummary = async (
    fileId: number | string,
    localId: string,
    fileName: string,
    token: string
  ) => {
    updateFile(localId, {
      status: "summarizing",
      progress: 100,
    })

    try {
      const response = await fetch(
        `/api/v1/files/${fileId}/summarize`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            length,
            style,
          }),
        }
      )

      const data = await response.json()

if (!response.ok) {
  throw new Error(
    data?.detail ||
    data?.error ||
    "Summary generation failed"
  )
}

if (!data || typeof data !== "object") {
  throw new Error(
    "The backend returned null. Check the summarize endpoint."
  )
}

if (!data.content) {
  throw new Error(
    "The backend response does not contain summary content."
  )
}

      // Mark file as completed.
      updateFile(localId, {
        status: "success",
        summaryError: undefined,
      })

      // Create the assistant message.
      const assistantMessage: Message = {
        id: String(
          data.message_id ||
          `summary-${fileId}-${Date.now()}`
        ),
        role: "assistant",
        content:
          `Here is the summary of **${data.filename || fileName}**:\n\n` +
          data.content,
        timestamp:
          data.created_at || new Date().toISOString(),
      }

      // Add the summary to the conversation.
      onAddMessage(assistantMessage)

      toast({
        title: "Summary generated",
        description: `Summary for ${fileName} is ready.`,
      })

    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Could not generate summary"

      updateFile(localId, {
        status: "error",
        summaryError: message,
      })

      toast({
        title: "Summary generation failed",
        description: message,
        variant: "destructive",
      })
    }
  }

  // Upload files individually.
  const uploadFiles = (filesToUpload: File[]) => {
    const token = localStorage.getItem("token")

    if (!token) {
      toast({
        title: "Authentication required",
        description: "Please log in before uploading files.",
        variant: "destructive",
      })
      return
    }

    const allowedExtensions = [".pdf", ".txt", ".md"]

    const validFiles = filesToUpload.filter((file) => {
      const extension = file.name
        .substring(file.name.lastIndexOf("."))
        .toLowerCase()

      return allowedExtensions.includes(extension)
    })

    if (validFiles.length !== filesToUpload.length) {
      toast({
        title: "Unsupported file",
        description: "Only PDF, TXT and MD files are supported.",
        variant: "destructive",
      })
    }

    validFiles.forEach((file) => {
      const localId =
        `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`

      const newFile: UploadedFile = {
        localId,
        id: localId,
        name: file.name,
        size: file.size,
        type: file.type,
        status: "uploading",
        progress: 0,
      }

      setFiles((previousFiles) => [
        ...previousFiles,
        newFile,
      ])

      const formData = new FormData()
      formData.append("files", file)

      const xhr = new XMLHttpRequest()

      xhr.open(
        "POST",
        `/api/v1/files/upload/${sessionId}`
      )

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const percent = Math.round(
            (event.loaded / event.total) * 100
          )

          updateFile(localId, {
            progress: percent,
          })
        }
      }

      xhr.onload = async () => {
        try {
          const data = JSON.parse(xhr.responseText)

          if (xhr.status < 200 || xhr.status >= 300) {
            throw new Error(
              data.error ||
              data.detail ||
              "Upload failed"
            )
          }

          if (!data.id) {
            throw new Error(
              "The backend did not return a file ID."
            )
          }

          // Keep localId unchanged; store backend ID separately.
          updateFile(localId, {
            id: String(data.id),
            progress: 100,
            status: "summarizing",
          })

          toast({
            title: "Upload successful",
            description: `${file.name} uploaded. Generating summary...`,
          })

          await generateSummary(
            data.id,
            localId,
            file.name,
            token
          )

        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : "Upload failed"

          updateFile(localId, {
            status: "error",
            summaryError: message,
            progress: 0,
          })

          toast({
            title: "Upload failed",
            description: message,
            variant: "destructive",
          })
        }
      }

      xhr.onerror = () => {
        updateFile(localId, {
          status: "error",
          progress: 0,
          summaryError: "Network error during upload.",
        })

        toast({
          title: "Upload failed",
          description: `${file.name} could not be uploaded.`,
          variant: "destructive",
        })
      }

      xhr.send(formData)
    })
  }

  const handleDragEnter = (
    event: DragEvent<HTMLDivElement>
  ) => {
    event.preventDefault()
    event.stopPropagation()
    setIsDragging(true)
  }

  const handleDragLeave = (
    event: DragEvent<HTMLDivElement>
  ) => {
    event.preventDefault()
    event.stopPropagation()
    setIsDragging(false)
  }

  const handleDragOver = (
    event: DragEvent<HTMLDivElement>
  ) => {
    event.preventDefault()
    event.stopPropagation()
  }

  const handleDrop = (
    event: DragEvent<HTMLDivElement>
  ) => {
    event.preventDefault()
    event.stopPropagation()
    setIsDragging(false)

    const droppedFiles = Array.from(
      event.dataTransfer.files
    )

    if (droppedFiles.length > 0) {
      uploadFiles(droppedFiles)
    }
  }

  const handleFileSelect = (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const selectedFiles = event.target.files

    if (selectedFiles && selectedFiles.length > 0) {
      uploadFiles(Array.from(selectedFiles))
    }

    event.target.value = ""
  }

  const handleRemoveFile = (localId: string) => {
    setFiles((previousFiles) =>
      previousFiles.filter(
        (file) => file.localId !== localId
      )
    )
  }

  return (
    <div className="space-y-4">

      {/* Summary customization */}
      <div className="rounded-lg border border-border bg-card p-4 space-y-4">

        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" />

          <h3 className="font-semibold text-foreground">
            Customize your summary
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">

          <div className="space-y-2">
            <label className="text-sm font-medium">
              Summary length
            </label>

            <select
              value={length}
              onChange={(event) =>
                setLength(event.target.value as SummaryLength)
              }
              className="w-full rounded-lg border border-border bg-background p-2.5 text-sm"
            >
              <option value="short">Short</option>
              <option value="medium">Medium</option>
              <option value="detailed">Detailed</option>
            </select>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">
              Summary style
            </label>

            <select
              value={style}
              onChange={(event) =>
                setStyle(event.target.value as SummaryStyle)
              }
              className="w-full rounded-lg border border-border bg-background p-2.5 text-sm"
            >
              <option value="paragraph">Paragraph</option>
              <option value="bullet_points">Bullet Points</option>
              <option value="faq">FAQ</option>
            </select>
          </div>

        </div>
      </div>

      {/* Upload area */}
      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative rounded-lg border-2 border-dashed transition-all ${
          isDragging
            ? "border-primary bg-primary/5"
            : "border-border bg-card hover:border-primary/50"
        }`}
      >

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.txt,.md"
          onChange={handleFileSelect}
          className="hidden"
        />

        <div className="flex items-center gap-3 p-4">

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-all"
          >
            <Upload className="h-4 w-4" />
            Upload & Generate Summary
          </button>

          <div className="flex-1 text-sm text-muted-foreground">
            or drag and drop PDF, TXT or MD files here
          </div>

        </div>

        {isDragging && (
          <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-primary/10 backdrop-blur-sm">
            <div className="text-center">
              <Upload className="mx-auto mb-2 h-8 w-8 text-primary" />

              <p className="text-sm font-medium">
                Drop files to upload
              </p>
            </div>
          </div>
        )}

      </div>

      {/* Uploaded files */}
      {files.length > 0 && (
        <div className="space-y-3">

          <h3 className="text-sm font-medium text-foreground">
            Uploaded Files & Summaries
          </h3>

          {files.map((file) => (
            <div
              key={file.localId}
              className="rounded-lg border border-border bg-card p-3"
            >

              <div className="flex items-center gap-3">

                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted text-xl">
                  {getFileIcon(file.type)}
                </div>

                <div className="min-w-0 flex-1">

                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-medium">
                      {file.name}
                    </p>

                    {(file.status === "uploading" ||
                      file.status === "summarizing") && (
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    )}

                    {file.status === "success" && (
                      <CheckCircle2 className="h-4 w-4 text-green-500" />
                    )}

                    {file.status === "error" && (
                      <XCircle className="h-4 w-4 text-destructive" />
                    )}
                  </div>

                  <div className="mt-1 flex items-center gap-2">

                    <p className="text-xs text-muted-foreground">
                      {formatFileSize(file.size)}
                    </p>

                    {file.status === "uploading" && (
                      <p className="text-xs text-primary">
                        Uploading: {file.progress}%
                      </p>
                    )}

                    {file.status === "summarizing" && (
                      <p className="text-xs text-primary">
                        Generating summary...
                      </p>
                    )}

                    {file.status === "success" && (
                      <p className="text-xs text-green-600">
                        Summary ready — check the chat
                      </p>
                    )}

                    {file.status === "error" && (
                      <p className="text-xs text-destructive">
                        Failed
                      </p>
                    )}

                  </div>

                  {file.status === "uploading" && (
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full bg-primary transition-all duration-300"
                        style={{
                          width: `${file.progress}%`,
                        }}
                      />
                    </div>
                  )}

                </div>

                <button
                  type="button"
                  onClick={() => handleRemoveFile(file.localId)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-muted"
                  aria-label="Remove file from list"
                >
                  <X className="h-4 w-4 text-muted-foreground" />
                </button>

              </div>

              {file.summaryError && (
                <p className="mt-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                  {file.summaryError}
                </p>
              )}

            </div>
          ))}

        </div>
      )}

    </div>
  )
}
