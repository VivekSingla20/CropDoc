import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  BookOpen,
  CloudSun,
  History,
  LayoutDashboard,
  LogOut,
  Leaf,
  LineChart,
  Menu,
  Radar,
  ScanLine,
  ShieldCheck,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { system } from '../api/endpoints'
import ChatWidget from './ChatWidget'
import { ChatProvider } from '../context/ChatContext'

const NAV_ITEMS = [
  { to: '/detect', label: 'Detect', icon: ScanLine, public: true },
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, public: false },
  { to: '/history', label: 'History', icon: History, public: false },
  { to: '/fields', label: 'Fields', icon: LineChart, public: false },
  { to: '/outbreaks', label: 'Outbreaks', icon: Radar, public: true },
  { to: '/weather', label: 'Weather & Risk', icon: CloudSun, public: true },
  { to: '/treatments', label: 'Disease Library', icon: BookOpen, public: true },
]

export default function Layout() {
  const { isAuthenticated, user, signOut } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [health, setHealth] = useState(null)
  const location = useLocation()

  // Close the mobile menu whenever the route changes.
  useEffect(() => setMenuOpen(false), [location.pathname])

  // One health check on load powers the "model not trained" banner.
  useEffect(() => {
    system.health().then(setHealth).catch(() => setHealth(null))
  }, [])

  const visibleItems = NAV_ITEMS.filter((item) => item.public || isAuthenticated)
  const initial = user?.full_name?.trim()?.[0]?.toUpperCase() || 'U'

  return (
    <ChatProvider>
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur-md no-print">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex shrink-0 items-center gap-2.5">
            <span className="rounded-xl bg-gradient-to-br from-leaf-600 to-leaf-800 p-1.5 shadow-sm">
              <Leaf className="h-5 w-5 text-white" aria-hidden="true" />
            </span>
            <span className="flex items-baseline gap-1.5 leading-none">
              <span className="font-display text-lg font-extrabold tracking-tight text-slate-900">CropDoc</span>
              <span className="hidden text-[10px] font-semibold uppercase tracking-wider text-leaf-700 sm:inline">
                Diagnostics
              </span>
            </span>
          </Link>

          <nav className="segmented hidden xl:flex">
            {visibleItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `flex items-center gap-2 whitespace-nowrap ${isActive ? 'segmented-btn-active' : 'segmented-btn'}`
                }
              >
                <Icon className="hidden h-4 w-4 2xl:block" aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            {health && (
              <span
                className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium 2xl:inline-flex ${
                  health.model_loaded ? 'bg-leaf-50 text-leaf-700' : 'bg-amber-50 text-amber-800'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${health.model_loaded ? 'bg-leaf-500 animate-pulse' : 'bg-amber-500'}`}
                  aria-hidden="true"
                />
                {health.model_loaded ? 'Model ready' : 'Model offline'}
              </span>
            )}

            {isAuthenticated ? (
              <div className="hidden items-center gap-1 xl:flex">
                <Link to="/profile" className="btn-ghost" title={user?.email}>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-leaf-100 text-xs font-bold text-leaf-800">
                    {initial}
                  </span>
                  <span className="max-w-[9rem] truncate">{user?.full_name}</span>
                </Link>
                <button type="button" onClick={signOut} className="btn-ghost" title="Sign out">
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="hidden items-center gap-2 xl:flex">
                <Link to="/login" className="btn-ghost">
                  Sign in
                </Link>
                <Link to="/register" className="btn-primary">
                  Create account
                </Link>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className="btn-ghost xl:hidden"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav className="animate-fade-in border-t border-slate-200 bg-white px-4 py-3 xl:hidden">
            <div className="flex flex-col gap-1">
              {visibleItems.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
                      isActive ? 'bg-leaf-50 text-leaf-700' : 'text-slate-700 hover:bg-slate-100'
                    }`
                  }
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {label}
                </NavLink>
              ))}
              <div className="my-2 border-t border-slate-200" />
              {isAuthenticated ? (
                <>
                  <Link to="/profile" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-leaf-100 text-xs font-bold text-leaf-800">
                      {initial}
                    </span>
                    {user?.full_name}
                  </Link>
                  <button
                    type="button"
                    onClick={signOut}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-red-600 hover:bg-red-50"
                  >
                    <LogOut className="h-4 w-4" /> Sign out
                  </button>
                </>
              ) : (
                <div className="flex gap-2 px-1 pt-1">
                  <Link to="/login" className="btn-secondary flex-1">
                    Sign in
                  </Link>
                  <Link to="/register" className="btn-primary flex-1">
                    Create account
                  </Link>
                </div>
              )}
            </div>
          </nav>
        )}
      </header>

      {health && !health.model_loaded && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-sm text-amber-900 no-print">
          <strong>No trained model loaded.</strong> Detection is unavailable until a checkpoint exists.
          Train one with <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs">python -m cropdoc.train</code>.
        </div>
      )}

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white py-8 no-print">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 to-leaf-50/60 p-4 sm:p-5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white shadow-sm">
              <ShieldCheck className="h-5 w-5 text-leaf-700" aria-hidden="true" />
            </span>
            <div>
              <p className="font-display text-sm font-bold text-slate-900">Decision support notice</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                CropDoc gives AI-assisted guidance from a photo of a leaf and local weather data. It does not
                replace an in-person inspection — always confirm severe or high-cost treatments with your local
                agricultural extension officer before applying chemicals.
              </p>
            </div>
          </div>

          <div className="flex flex-col items-center gap-2 text-center text-xs text-slate-500">
            <p className="font-medium text-slate-600">
              Smart Crop Disease Detection &amp; Treatment Recommendation Using Deep Learning
            </p>
            <p>
              Minor Project · CSE Department · UIET, Panjab University, Chandigarh
              {health?.database === 'memory' && (
                <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                  in-memory storage
                </span>
              )}
            </p>
          </div>
        </div>
      </footer>
      <ChatWidget />
    </div>
    </ChatProvider>
  )
}
