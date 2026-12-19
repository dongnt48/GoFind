import { PlansPage } from './features/evaluation/plans';
import { ModelSettingsPage } from './features/evaluation/model-page';
import { createRoot } from 'react-dom/client';
import { useLayoutEffect, useRef } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { SearchBriefPage } from './features/chat/search-brief-page';
import { ChatPage } from './features/chat/chat-page';
import { ClockPage } from './features/evaluation/clock-page';
import { DatasetLayout } from './features/dataset/dataset-layout';
import { DatasetImportPage } from './features/dataset/dataset-import-page';
import { DatasetRecordsPage } from './features/dataset/dataset-records-page';
import { DatasetDetailPage } from './features/dataset/dataset-detail-page';
import { DatasetCreatePage } from './features/dataset/dataset-create-page';
import { AppHeader } from './components/app-header';
import { chatIdentityKey, currentIdentity, evaluationOwners } from './api';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import './styles.css';

const client = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

function rememberedChatPath(actor: string) {
  try {
    const path = sessionStorage.getItem('gofind:chat:' + actor);
    return path && /^\/(?:#[a-f0-9-]{36})?$/.test(path) ? path : '/';
  } catch {
    return '/';
  }
}

function OwnerListingCreate() {
  const { data: viewer } = useQuery({ queryKey: ['evaluation-identity'], queryFn: currentIdentity, refetchOnMount: false });
  const { data: owners } = useQuery({ queryKey: ['evaluation-owners'], queryFn: evaluationOwners });
  if (viewer?.role !== 'owner') return <Navigate to="/listings" replace />;
  const owner = owners?.find(({ id }) => id === viewer.owner_id) ?? { id: viewer.owner_id, name: '' };
  return <DatasetCreatePage key={owner.id} kind="listings" scope="catalogue" owner={owner} />;
}

function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const chatPaths = useRef(new Map<string, string>());
  const previousActor = useRef<string | undefined>(undefined);
  // Establish the browser cookie before other requests use the selected identity.
  const identity = useQuery({
    queryKey: ['evaluation-identity'],
    queryFn: currentIdentity,
    refetchOnWindowFocus: true,
  });
  const actor = identity.data ? chatIdentityKey(identity.data) : undefined;
  const changedActor = !!actor && !!previousActor.current && previousActor.current !== actor;
  const savedPath = actor ? chatPaths.current.get(actor) ?? rememberedChatPath(actor) : '/';
  const currentPath = '/' + location.hash;
  const chatPath = location.pathname === '/' && !changedActor ? currentPath : savedPath;

  useLayoutEffect(() => {
    const onReset = () => {
      chatPaths.current.clear();
    };
    window.addEventListener('gofind:reset', onReset);
    return () => window.removeEventListener('gofind:reset', onReset);
  }, []);

  useLayoutEffect(() => {
    if (!actor) return;
    const changed = !!previousActor.current && previousActor.current !== actor;
    previousActor.current = actor;
    if (location.pathname !== '/') return;
    if (changed) {
      const nextPath = chatPaths.current.get(actor) ?? rememberedChatPath(actor);
      if (nextPath !== '/' + location.hash) navigate(nextPath, { replace: true });
    } else {
      const path = '/' + location.hash;
      chatPaths.current.set(actor, path);
      try { sessionStorage.setItem('gofind:chat:' + actor, path); } catch { /* The in-memory path still works. */ }
    }
  }, [actor, location.pathname, location.hash, navigate]);

  if (!identity.data) {
    return (
      <main className="app-initializing" aria-live="polite">
        {identity.isError ? (
          <>
            <p role="alert">Không tải được danh tính người dùng.</p>
            <button onClick={() => identity.refetch()}>Thử lại</button>
          </>
        ) : <p>Đang tải GoFind…</p>}
      </main>
    );
  }

  const openingSession = changedActor && location.pathname === '/' && savedPath !== currentPath;

  return (
    <div className="app-layout">
      <AppHeader chatPath={chatPath} />
      <div className="app-content">
        {openingSession ? (
          <main className="app-initializing" aria-live="polite"><p>Đang mở phiên của người dùng…</p></main>
        ) : (
          <Routes>
            <Route path="/" element={<ChatPage key={actor} actor={actor!} />} />
            <Route path="/evaluation/plans" element={<PlansPage chatPath={chatPath} />} />
            <Route path="/evaluation/model" element={<ModelSettingsPage chatPath={chatPath} />} />
            <Route path="/search-brief" element={<SearchBriefPage key={actor} actor={actor!} chatPath={chatPath} />} />
            <Route path="/listings" element={<DatasetLayout scope="catalogue" />}>
              <Route index element={<DatasetRecordsPage kind="listings" scope="catalogue" />} />
              <Route path="record/:id" element={<DatasetDetailPage kind="listings" scope="catalogue" />} />
              <Route path="create" element={<OwnerListingCreate />} />
              <Route path="places" element={<DatasetRecordsPage key="catalogue-places" kind="places" scope="catalogue" />} />
              <Route path="places/create" element={<DatasetCreatePage key="catalogue-place-create" kind="places" scope="catalogue" />} />
              <Route path="places/record/:id" element={<DatasetDetailPage kind="places" scope="catalogue" />} />
              <Route path="import" element={<DatasetImportPage />} />
            </Route>
            <Route path="/evaluation/data" element={<DatasetLayout />}>
              <Route index element={<Navigate to="listings" replace />} />
              <Route path="listings" element={<DatasetRecordsPage key="listings" kind="listings" />} />
              <Route path="places" element={<DatasetRecordsPage key="places" kind="places" />} />
              <Route path="listings/create" element={<DatasetCreatePage key="listing-create" kind="listings" />} />
              <Route path="places/create" element={<DatasetCreatePage key="place-create" kind="places" />} />
              <Route path="listings/record/:id" element={<DatasetDetailPage kind="listings" />} />
              <Route path="places/record/:id" element={<DatasetDetailPage kind="places" />} />
              <Route path="import" element={<DatasetImportPage />} />
            </Route>
            <Route path="/evaluation/clock" element={<ClockPage />} />
            <Route path="/evaluation/identity" element={<Navigate to="/evaluation/clock" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
