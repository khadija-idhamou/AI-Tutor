
import { NextResponse } from "next/server"

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization")

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      )
    }

    const token = authHeader.split(" ")[1]
    const body = await request.json()
    const title = body.title

    if (
      !title ||
      typeof title !== "string" ||
      !title.trim()
    ) {
      return NextResponse.json(
        { error: "Title is required" },
        { status: 400 }
      )
    }

    const backendUrl = process.env.BACKEND_API_URL

    if (!backendUrl) {
      console.error("BACKEND_API_URL is not configured")

      return NextResponse.json(
        { error: "Backend URL is not configured" },
        { status: 500 }
      )
    }

    const backendResponse = await fetch(
      `${backendUrl}/api/v1/chats/`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: title.trim(),
        }),
      }
    )

    if (!backendResponse.ok) {
      const errorText = await backendResponse.text()

      console.error("CREATE CHAT BACKEND ERROR:", errorText)

      return NextResponse.json(
        {
          error: "Failed to create chat session",
          details: errorText,
        },
        { status: backendResponse.status }
      )
    }

    const data = await backendResponse.json()

    return NextResponse.json({
      id: data.id,
      title: data.title,
      created_at: data.created_at,
    })
  } catch (error) {
    console.error("Error creating chat:", error)

    return NextResponse.json(
      {
        error: "Failed to create chat",
        details:
          error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    )
  }
}
