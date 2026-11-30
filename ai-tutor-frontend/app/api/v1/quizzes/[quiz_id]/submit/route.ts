import { NextRequest, NextResponse } from "next/server";

interface RouteParams {
  params: Promise<{ quiz_id: string }>;
}

export async function POST(
  request: NextRequest,
  { params }: RouteParams
) {
  try {
    // 1. Vérifier l'authentification
    const authHeader = request.headers.get("authorization");

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const token = authHeader.split(" ")[1];
    const { quiz_id } = await params;

    // 2. Récupérer les réponses de l'étudiant
    const body = await request.json();

    // 3. Envoyer les réponses au Backend FastAPI
    const response = await fetch(
      `${process.env.BACKEND_API_URL}/api/v1/quizzes/${quiz_id}/submit`,
      {
        method: "POST",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      }
    );

    // 4. Lire la réponse du Backend
    const data = await response.json();

    // 5. Gérer les erreurs
    if (!response.ok) {
      return NextResponse.json(
        { error: data.detail || "Failed to submit Quiz" },
        { status: response.status }
      );
    }

    // 6. Retourner le résultat et les corrections
    return NextResponse.json(data, { status: response.status });

  } catch (error) {
    console.error("Error submitting Quiz:", error);

    return NextResponse.json(
      { error: "Failed to submit Quiz" },
      { status: 500 }
    );
  }
}