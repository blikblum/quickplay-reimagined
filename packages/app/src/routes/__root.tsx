import { createRootRoute, Link } from "@tanstack/react-router";
import { RootLayout } from "@/components/RootLayout";

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: () => (
    <Link className="px-6 underline" to="/">
      Return to systems
    </Link>
  ),
});
