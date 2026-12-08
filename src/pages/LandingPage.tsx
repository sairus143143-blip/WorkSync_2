import { ArrowRightIcon, ClipboardCheckIcon, FolderKanbanIcon, UsersIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Logo } from '../components/layout/Logo';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';

const features = [
  {
    icon: UsersIcon,
    title: 'Coordinate your team',
    description: 'Keep employee information and team responsibilities organized in one place.'
  },
  {
    icon: FolderKanbanIcon,
    title: 'Track projects and tasks',
    description: 'See project work, task ownership, and progress across your team.'
  },
  {
    icon: ClipboardCheckIcon,
    title: 'Review work and attendance',
    description: 'Bring attendance and weekly progress reports into the same workspace.'
  }
];

export function LandingPage() {
  const { settings } = useSettings();
  const { isAuthenticated } = useAuth();
  const destination = isAuthenticated ? '/dashboard' : '/login';
  const actionLabel = isAuthenticated ? 'Open workspace' : 'Log in';

  return (
    <div className="min-h-screen bg-bg text-ink">
      <header className="border-b border-line bg-white/80">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link to="/" aria-label={`${settings.systemName} home`}>
            <Logo />
          </Link>
          <nav aria-label="Main navigation" className="flex items-center gap-3">
            <Link to={destination} className="rounded-lg px-4 py-2 text-sm font-medium text-ink hover:bg-bg">
              {actionLabel}
            </Link>
            {!isAuthenticated && (
              <Link to="/sign-up" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover">
                Create account
              </Link>
            )}
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-primary/15 bg-primary/5 px-3 py-1.5 text-xs font-semibold text-primary">
              Employee workforce &amp; productivity management
            </p>
            <h1 className="mt-6 max-w-2xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
              {settings.tagline || 'Connect. Manage. Accomplish.'}
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-muted sm:text-lg">
              Bring employee coordination, projects, tasks, attendance, and progress into one clear workspace.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to={destination} className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-primary-fg shadow-sm transition hover:bg-primary-hover">
                {actionLabel}
                <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a href="#features" className="rounded-lg px-5 py-3 text-sm font-semibold text-ink hover:bg-white">
                Explore features
              </a>
            </div>
          </div>

          <div className="rounded-3xl border border-line bg-white p-6 shadow-xl shadow-primary/5 sm:p-8">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-muted">One place for your team</p>
                <h2 className="mt-1 text-xl font-semibold tracking-tight">{settings.systemName}</h2>
              </div>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <FolderKanbanIcon className="h-6 w-6" aria-hidden="true" />
              </div>
            </div>
            <div className="mt-7 space-y-3">
              {['Employee coordination', 'Projects and tasks', 'Attendance and progress'].map((item) => (
                <div key={item} className="flex items-center gap-3 rounded-xl bg-bg px-4 py-3">
                  <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
                  <span className="text-sm font-medium text-ink">{item}</span>
                </div>
              ))}
            </div>
            <p className="mt-6 border-t border-line pt-5 text-sm leading-6 text-muted">
              {settings.tagline || 'Connect. Manage. Accomplish.'}
            </p>
          </div>
        </section>

        <section id="features" className="border-y border-line bg-white py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-primary">Work together, clearly</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">The essentials for managing work</h2>
              <p className="mt-3 leading-7 text-muted">
                Give your team a shared view of the people, projects, and progress that keep work moving.
              </p>
            </div>
            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {features.map(({ icon: Icon, title, description }) => (
                <article key={title} className="rounded-2xl border border-line bg-bg p-6">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-5 text-lg font-semibold">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted">{description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-5 py-14 sm:flex-row sm:items-center sm:px-8">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Ready to get started?</h2>
            <p className="mt-2 text-sm text-muted">Sign in to continue to your WorkSync workspace.</p>
          </div>
          <Link to={destination} className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-primary-fg hover:bg-primary-hover">
            {actionLabel}
            <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>
      </main>

      <footer className="border-t border-line px-5 py-6 text-center text-xs text-muted sm:px-8">
        © {new Date().getFullYear()} {settings.systemName}
      </footer>
    </div>
  );
}
