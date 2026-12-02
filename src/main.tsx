import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { systemClock } from './adapters/system-clock';
import { webIds } from './adapters/id';
import { createAnthropicEngine } from './adapters/anthropic-engine';
import {
  browserStorage,
  createApiKeyStorage,
  createSettingsStorage,
  createTaskStorage,
} from './adapters/local-storage';
import { StoreProvider, useModelEngineFailure, useTasks } from './app/store';
import { TODAY_ROUTE, useRoute, type Route } from './app/router';
import { useToday } from './app/use-today';
import { useInstallPrompt, type InstallPrompt } from './app/use-install-prompt';
import { useApiKey, type UseApiKey } from './app/use-api-key';
import { useCloudSuggestions, type UseCloudSuggestions } from './app/use-cloud-suggestions';
import { useRetentionDays, type UseRetentionDays } from './app/use-retention-days';
import type { LocalDate } from './core/localdate';
import type { Task } from './core/task';
import { Shell } from './ui/shell/Shell';
import { Today } from './ui/today/Today';
import { Lists } from './ui/lists/Lists';
import { Archive } from './ui/archive/Archive';
import { TaskDetail } from './ui/task-detail/TaskDetail';
import { Settings } from './ui/settings/Settings';
import { ErrorBoundary } from './ui/components/ErrorBoundary';
import './ui/theme.css';

/**
 * Registers the generated service worker (AC 1, AC 2, AC 3).
 *
 * The one call this story adds, and the only path consistent with
 * `script-src 'self'`: importing `registerSW` from the virtual module rather
 * than letting the plugin inject a script of its own (`injectRegister: false`
 * in `vite.config.ts`). `registerType: 'autoUpdate'` means there is nothing
 * else to wire up here — no prompt, no reload button, no state read anywhere
 * in the app — the new worker takes over and the next load serves from it.
 *
 * In `npm run dev` this resolves to a no-op: the plugin only generates and
 * serves a worker during `vite build`/`vite preview`, so the call is safe to
 * leave unconditional (AC 1's dev-server check stays unaffected by this story).
 */
registerSW();

/**
 * The one composition root for the browser runtime.
 *
 * Adapters are constructed here and nowhere else: `systemClock` is the only
 * `Date`-touching object in the app, `createTaskStorage` the only thing that
 * will ever hold a reference to `localStorage`, and `webIds` the only generator
 * of an identifier. Each surface receives what it needs rather than reaching
 * for a runtime of its own (AD-1, AD-2, AD-6). The Node harness has its own
 * root and supplies the Fixture's fixed reference date and its own fakes
 * through the same three ports, which is what makes the two agree by
 * construction.
 */
const container = document.querySelector('#root');

if (container === null) {
  // The mount point is part of the build, not part of the user's data. Its
  // absence is a broken artifact, and there is nothing a recovery panel could
  // offer — the boundary it would live in has nowhere to render.
  throw new Error('Mount point #root is missing from index.html.');
}

// A `null` backing store is not an error path: it is the in-memory session that
// AC 5 requires, and the adapter answers for it the same way it answers for a
// refused write.
//
// Constructed once and shared between the two adapters below (Story 6.1):
// `browserStorage()`'s probe write/cleanup must happen exactly once per
// session, which a second call would repeat for no reason.
const backing = browserStorage();
const taskStorage = createTaskStorage(backing);
const apiKeyStorage = createApiKeyStorage(backing);
const settingsStorage = createSettingsStorage(backing);

/**
 * The Model Engine (Story 6.3, AD-11). Built with no argument, which is
 * exactly what makes `createAnthropicEngine`'s default parameter the thing
 * the real app runs on — only `tests/unit/anthropic-engine.test.ts` ever
 * passes a `clientFor` of its own.
 */
const suggestionEngine = createAnthropicEngine();

/**
 * The composition: one reference date, handed to everything that needs one.
 *
 * It is a component rather than a module-scope `systemClock.today()` because
 * the value has to stay current. `today` is the date FR-23 resolves `Friday`
 * against and *persists* into `dueDate`, so a read taken once at page load
 * would, in a tab left open past local midnight, store a date a week off
 * (AD-2). `useToday` holds it in state and re-reads the port; everything below
 * still receives a plain string, so no surface and nothing on the capture path
 * reads a clock.
 *
 * Reading it once and passing it to the chrome, the store and the work area
 * alike is still the point: the header's date, the reference date the list is
 * computed against, and the date a capture parses against cannot disagree.
 *
 * The adapters are constructed outside, at module scope, so a re-render never
 * builds a second one — `storage` identity is what the store's reducer is
 * memoised on.
 */
function App() {
  const today = useToday(systemClock);
  const route = useRoute();
  // Mounted exactly once, here, so `beforeinstallprompt` is never missed
  // while the user is on a different route (src/app/use-install-prompt.ts).
  const install = useInstallPrompt();
  // Same shape, no timing constraint of its own (src/app/use-api-key.ts).
  const apiKey = useApiKey(apiKeyStorage);
  // Same shape again, over the fourth document (src/app/use-cloud-suggestions.ts).
  const cloudSuggestions = useCloudSuggestions(settingsStorage);
  // Same shape, over the same document's other field (Story 8.2,
  // src/app/use-retention-days.ts).
  const retentionDays = useRetentionDays(settingsStorage);

  return (
    <StoreProvider
      storage={taskStorage}
      ids={webIds}
      today={today}
      apiKeyStorage={apiKeyStorage}
      settingsStorage={settingsStorage}
      engine={suggestionEngine}
    >
      <RoutedSurface
        route={route}
        today={today}
        install={install}
        apiKey={apiKey}
        cloudSuggestions={cloudSuggestions}
        retentionDays={retentionDays}
      />
    </StoreProvider>
  );
}

/**
 * The route, resolved against the document, and rendered inside the shell
 * (AC 3, AC 4, AD-16, AD-20).
 *
 * **It is inside the provider because resolving a route needs the document.**
 * `#/task/<id>` names a Task that may not exist — a link kept after the Task
 * was deleted, a hand-typed id, a document restored from another device. The
 * hash alone cannot say; only the store can. So the lookup happens here, and an
 * id that matches nothing falls back to Today: no empty detail surface, no
 * error panel, nothing thrown. A wrong address is not a failure to report
 * (UX-DR21).
 *
 * The address bar is left exactly as the user asked for it in that case. The
 * app has nothing truer to replace it with, and rewriting it would erase the
 * evidence of what was actually requested — while the *shell* follows the
 * surface on screen rather than the hash, so the chrome never claims to be
 * somewhere the work area is not.
 *
 * **One boundary per routed surface, keyed by route** (AD-20). The key is what
 * makes recovery per-surface rather than per-session: without it React would
 * keep the same boundary instance across a navigation, so a surface that threw
 * would leave its recovery panel standing over the *next* surface, which had
 * done nothing wrong. With it, arriving somewhere new mounts a boundary that
 * has not failed.
 */
function RoutedSurface({
  route,
  today,
  install,
  apiKey,
  cloudSuggestions,
  retentionDays,
}: {
  route: Route;
  today: LocalDate;
  install: InstallPrompt;
  apiKey: UseApiKey;
  cloudSuggestions: UseCloudSuggestions;
  retentionDays: UseRetentionDays;
}) {
  const tasks = useTasks();
  // Read here, alongside `tasks`, rather than in `App()` (Story 6.5): both
  // read the store through context, which only exists for `StoreProvider`'s
  // descendants — `App()` constructs the provider in the same return it
  // would need to read from, so it is never one of them. `install`/`apiKey`/
  // `cloudSuggestions` have no such constraint, which is why only this value
  // is read down here instead.
  const modelEngineFailure = useModelEngineFailure();
  const task = route.kind === 'task' ? findRoutedTask(route, tasks) : null;
  // Before Settings existed, "task is null" and "route.kind !== 'task'" were
  // the same condition — every non-task route was Today. Settings breaks that
  // equivalence: falling back to Today has to be the one genuinely ambiguous
  // case (a task route naming an id nothing resolves), not every route that
  // happens not to carry a task.
  const effectiveRoute: Route = route.kind === 'task' && task === null ? TODAY_ROUTE : route;

  return (
    <Shell today={today} route={effectiveRoute}>
      {effectiveRoute.kind === 'today' && (
        <ErrorBoundary key="today">
          <Today today={today} retentionDays={retentionDays.days} />
        </ErrorBoundary>
      )}
      {effectiveRoute.kind === 'settings' && (
        <ErrorBoundary key="settings">
          <Settings
            available={install.available}
            promptInstall={install.promptInstall}
            hasApiKey={apiKey.hasKey}
            onSaveApiKey={apiKey.saveKey}
            onClearApiKey={apiKey.clearKey}
            hasCloudSuggestions={cloudSuggestions.enabled}
            onToggleCloudSuggestions={cloudSuggestions.toggle}
            modelEngineFailure={modelEngineFailure}
            retentionDays={retentionDays.days}
            onChangeRetentionDays={retentionDays.setDays}
          />
        </ErrorBoundary>
      )}
      {effectiveRoute.kind === 'lists' && (
        <ErrorBoundary key="lists">
          <Lists today={today} tasks={tasks} listId={null} retentionDays={retentionDays.days} />
        </ErrorBoundary>
      )}
      {effectiveRoute.kind === 'list' && (
        // No `effectiveRoute` rewrite needed for an unresolvable list id,
        // unlike `task`'s `findRoutedTask` fallback above — `Lists.tsx`
        // resolves that itself and renders its own index (Boundaries).
        <ErrorBoundary key={`list/${effectiveRoute.id}`}>
          <Lists
            today={today}
            tasks={tasks}
            listId={effectiveRoute.id}
            retentionDays={retentionDays.days}
          />
        </ErrorBoundary>
      )}
      {effectiveRoute.kind === 'archive' && (
        <ErrorBoundary key="archive">
          <Archive today={today} tasks={tasks} retentionDays={retentionDays.days} />
        </ErrorBoundary>
      )}
      {effectiveRoute.kind === 'task' && task !== null && (
        <ErrorBoundary key={`task/${task.id}`}>
          <TaskDetail task={task} />
        </ErrorBoundary>
      )}
    </Shell>
  );
}

/**
 * The Task a task route addresses, or `null` for every other route and for an
 * id no Task carries.
 *
 * An archived Task is *not* excluded. Archive decides what a **list** contains
 * (FR-2); it does not make a Task unaddressable, and a link to one that
 * answered with Today would be a surface disappearing on a date rather than on
 * anything the user did. Epic 3's Archive is where they are listed again.
 */
function findRoutedTask(route: Route, tasks: readonly Task[]): Task | null {
  if (route.kind !== 'task') return null;
  return tasks.find((task) => task.id === route.id) ?? null;
}

createRoot(container).render(
  <StrictMode>
    {/*
      The boundary is outside `App` so it also stands under the composition
      itself, not only under the surfaces inside it (AD-20).
    */}
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
