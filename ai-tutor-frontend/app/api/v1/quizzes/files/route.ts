import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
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

    // 2. Récupérer les fichiers depuis FastAPI
    const response = await fetch(
      `${process.env.BACKEND_API_URL}/api/v1/quizzes/files`,
      {
        method: "GET",
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    // 3. Gérer les erreurs du Backend
    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: data.detail || "Failed to fetch files" },
        { status: response.status }
      );
    }

    // 4. Retourner les fichiers au Frontend
    return NextResponse.json(data);

  } catch (error) {
    console.error("Error fetching Quiz files:", error);

    return NextResponse.json(
      { error: "Failed to fetch Quiz files" },
      { status: 500 }
    );
  }
}