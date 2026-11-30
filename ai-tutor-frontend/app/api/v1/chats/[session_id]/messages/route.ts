
import { type NextRequest, NextResponse } from "next/server"

async function getTokenFromRequest(request: NextRequest) {
  const authHeader = request.headers.get("authorization")

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new Error("Unauthorized")
  }

  return authHeader.split(" ")[1]
}

function getErrorResponse(error: unknown, message: string) {
  const unauthorized =
    error instanceof Error && error.message === "Unauthorized"

  return NextResponse.json(
    {
      error: unauthorized ? "Unauthorized" : message,
      details:
        error instanceof Error ? error.message : String(error),
    },
    { status: unauthorized ? 401 : 500 }
  )
}

// ========================================
// GET: Retrieve conversation messages
// ========================================

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ session_id: string }> }
) {
  try {
    const { session_id } = await context.params
    const token = await getTokenFromRequest(request)

    const backendUrl = process.env.BACKEND_API_URL

    if (!backendUrl) {
      return NextResponse.json(
        { error: "Backend URL is not configured" },
        { status: 500 }
      )
    }

    const response = await fetch(
      `${backendUrl}/api/v1/chats/${session_id}/messages`,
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

      console.error("GET MESSAGES BACKEND ERROR:", errorText)

      return NextResponse.json(
        {
          error: "Failed to fetch messages",
          details: errorText,
        },
        { status: response.status }
      )
    }

    const data = await response.json()

    const messages = Array.isArray(data)
      ? data.map((msg: any) => ({
          id: String(msg.id),
          role: msg.sender === "user" ? "user" : "assistant",
          content: msg.content,
          timestamp: msg.created_at,
          sources: Array.isArray(msg.sources)
            ? msg.sources
            : [],
        }))
      : []

    return NextResponse.json({
      success: true,
      messages,
      session_id,
    })
  } catch (error) {
    console.error("Error fetching messages:", error)

    return getErrorResponse(
      error,
      "Failed to fetch messages"
    )
  }
}

// ========================================
// POST: Send message and get AI response
// ========================================

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ session_id: string }> }
) {
  try {
    const { session_id } = await context.params
    const token = await getTokenFromRequest(request)

    const body = await request.json()
    const content = body.content

    if (
      !content ||
      typeof content !== "string" ||
      !content.trim()
    ) {
      return NextResponse.json(
        { error: "Content is required" },
        { status: 400 }
      )
    }

    const backendUrl = process.env.BACKEND_API_URL

    if (!backendUrl) {
      return NextResponse.json(
        { error: "Backend URL is not configured" },
        { status: 500 }
      )
    }

    const aiResponse = await fetch(
      `${backendUrl}/api/v1/chats/${session_id}/messages`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          content: content.trim(),
        }),
      }
    )

    if (!aiResponse.ok) {
      const errorText = await aiResponse.text()

      console.error("SEND MESSAGE BACKEND ERROR:", errorText)

      return NextResponse.json(
        {
          error: "Failed to send message",
          details: errorText,
        },
        { status: aiResponse.status }
      )
    }

    const aiData = await aiResponse.json()

    if (!aiData.ai_message || !aiData.user_message) {
      console.error("Invalid backend response:", aiData)

      return NextResponse.json(
        { error: "Invalid response from AI backend" },
        { status: 502 }
      )
    }

    // Preserve RAG sources returned by FastAPI.
    const sources = Array.isArray(aiData.sources)
      ? aiData.sources
      : []

    return NextResponse.json({
      message: aiData.ai_message.content,
      user_message: aiData.user_message,
      ai_message: aiData.ai_message,
      sources,
      session_id,
      timestamp: new Date().toISOString(),
    })
  } catch (error) {
    console.error("Error processing message:", error)

    return getErrorResponse(
      error,
      "Failed to process message"
    )
  }
}
