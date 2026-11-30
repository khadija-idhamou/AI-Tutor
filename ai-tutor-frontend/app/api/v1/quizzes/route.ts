import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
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

    // 2. Récupérer les paramètres du Quiz
    const body = await request.json();

    // 3. Transmettre la demande au Backend FastAPI
    const response = await fetch(
      `${process.env.BACKEND_API_URL}/api/v1/quizzes`,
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

    // 4. Récupérer la réponse du Backend
    const data = await response.json();

    // 5. Gérer les erreurs
    if (!response.ok) {
      return NextResponse.json(
        { error: data.detail || "Failed to create Quiz" },
        { status: response.status }
      );
    }

    // 6. Retourner le Quiz créé
    return NextResponse.json(data, { status: response.status });

  } catch (error) {
    console.error("Error creating Quiz:", error);

    return NextResponse.json(
      { error: "Failed to create Quiz" },
      { status: 500 }
    );
  }
}