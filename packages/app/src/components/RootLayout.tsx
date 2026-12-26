import { Outlet } from "@tanstack/react-router";
import { Gamepad2 } from "lucide-react";
export function RootLayout() {
  return (
    <div className="min-h-screen bg-muted/50">
      <header className="bg-background border-b">
        <div className="mx-auto flex items-center gap-3 px-6 py-4 max-w-6xl">
          <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Gamepad2 />
          </span>
          <span className="text-xl font-bold tracking-tight">Quickplay</span>
          <span className="ml-auto text-sm text-muted-foreground">Local library</span>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-7">
        <Outlet />
      </main>
    </div>
  );
}
