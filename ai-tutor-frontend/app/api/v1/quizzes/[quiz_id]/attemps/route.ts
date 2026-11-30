import { NextRequest, NextResponse } from "next/server";

interface RouteParams {
  params: Promise<{ quiz_id: string }>;
}

export async function GET(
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

    // 2. Récupérer l'historique des tentatives depuis FastAPI
    const response = await fetch(
      `${process.env.BACKEND_API_URL}/api/v1/quizzes/${quiz_id}/attempts`,
      {
        method: "GET",
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    // 3. Lire la réponse du Backend
    const data = await response.json();

    // 4. Gérer les erreurs
    if (!response.ok) {
      return NextResponse.json(
        { error: data.detail || "Failed to fetch Quiz attempts" },
        { status: response.status }
      );
    }

    // 5. Retourner l'historique au Frontend
    return NextResponse.json(data);

  } catch (error) {
    console.error("Error fetching Quiz attempts:", error);

    return NextResponse.json(
      { error: "Failed to fetch Quiz attempts" },
      { status: 500 }
    );
  }
}