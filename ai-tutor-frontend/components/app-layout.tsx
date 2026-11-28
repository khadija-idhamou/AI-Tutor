
import type React from "react"
import { Sidebar } from "@/components/sidebar"
import { ErrorBoundary } from "@/components/error-boundary"

interface AppLayoutProps {
  children: React.ReactNode
}

export function AppLayout({ children }: AppLayoutProps) {
  return (
    <ErrorBoundary>
      <div className="flex h-dvh w-full overflow-hidden bg-background">

        {/* Sidebar */}
        <aside className="hidden h-full shrink-0 md:flex">
          <Sidebar />
        </aside>

        {/* Main content */}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {children}
        </main>

      </div>
    </ErrorBoundary>
  )
}
