
"use client"

import { useEffect, useId, useState } from "react"
import mermaid from "mermaid"
import { Loader2 } from "lucide-react"

interface MindmapViewerProps {
  chart: string
}

export function MindmapViewer({ chart }: MindmapViewerProps) {
  const [svg, setSvg] = useState("")
  const [error, setError] = useState("")
  const uniqueId = useId().replace(/:/g, "")

  useEffect(() => {
    let cancelled = false

    async function renderMindmap() {
      try {
        setError("")
        setSvg("")

        const cleanChart = chart
          .replace(/^```mermaid\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim()

        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "default",
        })

        const result = await mermaid.render(
          `mindmap-${uniqueId}`,
          cleanChart
        )

        if (!cancelled) {
          setSvg(result.svg)
        }
      } catch (err) {
        console.error("Mermaid rendering error:", err)

        if (!cancelled) {
          setError(
            "Impossible d'afficher cette carte mentale. Vérifiez le format Mermaid généré."
          )
        }
      }
    }

    if (chart.trim()) {
      renderMindmap()
    }

    return () => {
      cancelled = true
    }
  }, [chart, uniqueId])

  return (
    <div className="mb-4 rounded-xl border border-border bg-card p-4">
      <h3 className="mb-3 font-semibold text-foreground">
        Your Mind Map
      </h3>

      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : !svg ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Rendering mind map...
        </div>
      ) : (
        <div
          className="w-full overflow-x-auto"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      )}
    </div>
  )
}
