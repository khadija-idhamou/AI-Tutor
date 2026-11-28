
import { type NextRequest, NextResponse } from "next/server"

interface RouteParams {
  params: Promise<{ session_id: string }>
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { session_id } = await params
    const formData = await request.formData()

    // Le composant frontend envoie un fichier avec la clé "files"
    const file = formData.get("files")

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "No file provided" },
        { status: 400 }
      )
    }

    // Le backend FastAPI attend la clé "file"
    const backendFormData = new FormData()
    backendFormData.append("file", file)

    const response = await fetch(
      `${process.env.BACKEND_API_URL}/api/v1/files/upload/${session_id}`,
      {
        method: "POST",
        body: backendFormData,
      }
    )

    const data = await response.json()

    if (!response.ok) {
      return NextResponse.json(
        { error: data.detail || data.error || "Upload failed" },
        { status: response.status }
      )
    }

    // Retourner directement les informations du fichier,
    // notamment son véritable ID.
    return NextResponse.json({
      success: true,
      id: data.id,
      filename: data.filename,
      file_type: data.file_type,
      file_size: data.file_size,
      text_extracted: data.text_extracted,
      uploaded_at: data.uploaded_at,
    })
  } catch (error) {
    console.error("File upload error:", error)

    return NextResponse.json(
      { error: "Failed to upload file" },
      { status: 500 }
    )
  }
}
