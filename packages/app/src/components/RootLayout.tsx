import { Outlet } from "@tanstack/react-router";
import { Gamepad2, Monitor } from "lucide-react";
import { Card } from "@/components/ui/card";

export function RootLayout() {
  return (
    <main className="grid min-h-dvh place-items-center bg-muted/60 p-5">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-2.5 text-2xl font-bold tracking-tight">
          <span className="grid size-10 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Gamepad2 aria-hidden="true" className="size-7" />
          </span>
          Quickplay
        </div>
        <Card className="rounded-2xl shadow-lg shadow-primary/5">
          <Outlet />
        </Card>
        <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Monitor aria-hidden="true" className="size-4" />
          Your profile stays on this device until you reload or close the app.
        </p>
      </div>
    </main>
  );
}
