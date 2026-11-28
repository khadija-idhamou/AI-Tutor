
import { type NextRequest, NextResponse } from "next/server"

interface RouteParams {
  params: Promise<{ file_id: string }>
}

export async function POST(
  request: NextRequest,
  { params }: RouteParams
) {
  try {
    const { file_id } = await params
    const authHeader = request.headers.get("authorization")

    if (!authHeader) {
      return NextResponse.json(
        { detail: "Authentication required" },
        { status: 401 }
      )
    }

    const body = await request.json()

    const response = await fetch(
      `${process.env.BACKEND_API_URL}/api/v1/files/${file_id}/summarize`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: authHeader,
        },
        body: JSON.stringify(body),
      }
    )

    const data = await response.json()

    if (!response.ok) {
      return NextResponse.json(
        { detail: data.detail || "Summary generation failed" },
        { status: response.status }
      )
    }

    return NextResponse.json(data)
  } catch (error) {
    console.error("Summary generation error:", error)

    return NextResponse.json(
      { detail: "Failed to generate summary" },
      { status: 500 }
    )
  }
}
