import { useQuery } from '@tanstack/react-query';
import { Compass, Info, Layers, Settings as SettingsIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { CatalogItem } from '@shared/registry';
import type { SkillDetail as Skill, SkillSummary } from '@shared/skill';
import { AppIcon } from './components/bits';
import { InstallWizard, type WizardSource } from './components/InstallWizard';
import { SkillWizard } from './components/SkillWizard';
import { cx } from './components/ui';
import { UpdateRequired } from './components/UpdateRequired';
import { UpdateBanner, useUpdateStatus } from './components/Updates';
import { api } from './lib/api';
import { useInstalled, useInstalledSkills, useRuntimes, useServerCount } from './lib/hooks';
import { dismissSplash } from './lib/splash';
import { About } from './pages/About';
import { Discover, type DiscoverSide } from './pages/Discover';
import { Installed, type InstalledSide } from './pages/Installed';
import { ServerDetail } from './pages/ServerDetail';
import { Settings } from './pages/Settings';
import { SkillDetail } from './pages/SkillDetail';
import { Welcome } from './pages/Welcome';

type Route = { page: 'discover' } | { page: 'server'; item: CatalogItem } | { page: 'skill'; skill: SkillSummary } | { page: 'installed' } | { page: 'settings' } | { page: 'about' };

function NavItem({ active, icon, label, badge, onClick }: { active: boolean; icon: ReactNode; label: string; badge?: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'no-drag flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-sm font-medium transition',
        active ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-sunken hover:text-ink',
      )}
    >
      {icon}
      <span className="flex-1 text-left">{label}</span>
      {!!badge && <span className="rounded-full bg-sunken px-1.5 text-[11px] text-muted">{badge}</span>}
      {active && <span className="size-1.5 rounded-full bg-spark" />}
    </button>
  );
}

export function App() {
  const [route, setRoute] = useState<Route>({ page: 'discover' });
  const [side, setSide] = useState<DiscoverSide>('servers');
  const [installedSide, setInstalledSide] = useState<InstalledSide>('servers');
  const [wizard, setWizard] = useState<WizardSource | null>(null);
  const [skillWizard, setSkillWizard] = useState<Skill | null>(null);
  const installed = useInstalled();
  const settings = useQuery({ queryKey: ['settings'], queryFn: api.settingsGet });
  const updates = useUpdateStatus();
  // Checked at launch, so the install wizard knows which runtimes exist when it picks a default variant.
  useRuntimes();
  const installedCount = useServerCount() + (useInstalledSkills().data?.skills.length ?? 0);
  const main = useRef<HTMLElement>(null);

  // Each side of Discover goes back to where it was; the other pages start at the top.
  const view = route.page === 'discover' ? `discover ${side}` : route.page === 'installed' ? `installed ${installedSide}` : route.page;
  const scrolled = useRef(new Map<string, number>());
  const leave = () => scrolled.current.set(view, main.current?.scrollTop ?? 0);
  useLayoutEffect(() => {
    main.current?.scrollTo({ top: view.startsWith('discover') ? (scrolled.current.get(view) ?? 0) : 0 });
  }, [view]);
  const go = (r: Route) => {
    leave();
    // Clicking the page you're on takes you to its top.
    if (r.page === route.page) main.current?.scrollTo({ top: 0 });
    setRoute(r);
  };
  const switchSide = (next: DiscoverSide) => {
    leave();
    setSide(next);
  };
  const section = route.page === 'server' || route.page === 'skill' ? 'discover' : route.page;

  // All wait for startup, so together they mark when the app is ready to show.
  const ready = !installed.isPending && !settings.isPending && !updates.isPending;
  useEffect(() => {
    if (ready) dismissSplash();
  }, [ready]);

  // The splash covers the window until settings load. If they can't, show the app rather than block it.
  if (!ready) return null;
  if (updates.data?.urgency?.level === 'required') return <UpdateRequired status={updates.data} />;
  if (settings.data && !settings.data.setupDone) return <Welcome />;

  return (
    <div className="flex h-full">
      <aside className="drag flex w-56 shrink-0 flex-col border-r border-line bg-panel/60 px-3 pt-11 pb-4">
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <AppIcon size={34} />
          <div>
            <div className="text-lg leading-tight font-semibold tracking-tight">
              Kumi
            </div>
            <div className="text-xs text-muted">MCP servers and skills</div>
          </div>
        </div>
        <nav className="space-y-1">
          <NavItem active={section === 'discover'} icon={<Compass className="size-4" />} label="Discover" onClick={() => go({ page: 'discover' })} />
          <NavItem active={section === 'installed'} icon={<Layers className="size-4" />} label="Installed" badge={installedCount} onClick={() => go({ page: 'installed' })} />
          <NavItem active={section === 'settings'} icon={<SettingsIcon className="size-4" />} label="Settings" onClick={() => go({ page: 'settings' })} />
        </nav>
        <div className="mt-auto">
          <NavItem active={section === 'about'} icon={<Info className="size-4" />} label="About" onClick={() => go({ page: 'about' })} />
        </div>
      </aside>

      <main ref={main} className="min-w-0 flex-1 overflow-y-auto">
        <div className="drag h-8" />
        <div className="mx-auto max-w-6xl px-8 pb-12">
          <UpdateBanner />
          {/* Keep Discover mounted so search results and scroll survive opening a server. */}
          <div hidden={route.page !== 'discover'}>
            <Discover
              side={side}
              onSide={switchSide}
              onOpen={(item) => go({ page: 'server', item })}
              onOpenSkill={(skill) => go({ page: 'skill', skill })}
              onOpenSettings={() => go({ page: 'settings' })}
            />
          </div>
          {route.page === 'server' && (
            <ServerDetail
              initial={route.item}
              onBack={() => go({ page: 'discover' })}
              onInstall={(server) => setWizard({ kind: 'registry', registryId: route.item.registryId, server })}
            />
          )}
          {route.page === 'skill' && <SkillDetail initial={route.skill} onBack={() => go({ page: 'discover' })} onInstall={setSkillWizard} />}
          {route.page === 'installed' && <Installed side={installedSide} onSide={setInstalledSide} onEdit={setWizard} onAddCustom={() => setWizard({ kind: 'custom' })} />}
          {route.page === 'settings' && <Settings />}
          {route.page === 'about' && <About />}
        </div>
      </main>

      {skillWizard && (
        <SkillWizard
          skill={skillWizard}
          onClose={() => setSkillWizard(null)}
          onViewInstalled={() => {
            setSkillWizard(null);
            setInstalledSide('skills');
            go({ page: 'installed' });
          }}
        />
      )}
      {wizard && (
        <InstallWizard
          source={wizard}
          onClose={() => setWizard(null)}
          onViewInstalled={() => {
            setWizard(null);
            setInstalledSide('servers');
            go({ page: 'installed' });
          }}
        />
      )}
    </div>
  );
}
