import { Outlet, Link } from '@tanstack/react-router'
import { useEffect } from 'react'
import { invalidate } from '@/stores/library'
import { Gamepad2 } from 'lucide-react'
export function RootLayout() {
  useEffect(() => {
    if (typeof tiny !== 'undefined')
      return tiny.api.on('libraryChanged', (data) => invalidate(data?.progress === true))
  }, [])
  return (
    <div className="min-h-screen bg-muted/50">
      <header className="bg-background border-b">
        <div className="mx-auto flex items-center gap-3 px-6 py-3">
          <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Gamepad2 />
          </span>
          <span className="text-xl font-bold tracking-tight">Quickplay</span>
          <nav className="ml-auto flex gap-1 text-sm font-medium">
            {(['/', '/systems'] as const).map((to) => (
              <Link
                key={to}
                to={to}
                activeOptions={{ exact: true }}
                className="rounded-lg px-3 py-2 hover:bg-muted"
                activeProps={{ className: 'bg-primary/10 text-primary' }}
              >
                {to === '/' ? 'Library' : 'Systems'}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto">
        <Outlet />
      </main>
    </div>
  )
}
