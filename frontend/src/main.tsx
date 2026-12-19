import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ChatPage } from './features/chat/chat-page';
import { DatasetLayout } from './features/dataset/dataset-layout';
import { DatasetImportPage } from './features/dataset/dataset-import-page';
import { DatasetRecordsPage } from './features/dataset/dataset-records-page';
import { DatasetDetailPage } from './features/dataset/dataset-detail-page';
import { DatasetCreatePage } from './features/dataset/dataset-create-page';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import './styles.css';

const client = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

function App() {
  const location = useLocation();
  const [chatPath, setChatPath] = useState('/');
  useEffect(() => {
    if (location.pathname === '/') setChatPath('/' + location.hash);
  }, [location.pathname, location.hash]);

  return (
    <Routes>
      <Route path="/" element={<ChatPage />} />
      <Route path="/evaluation/data" element={<DatasetLayout chatPath={chatPath} />}>
        <Route index element={<Navigate to="listings" replace />} />
        <Route path="listings" element={<DatasetRecordsPage key="listings" kind="listings" />} />
        <Route path="places" element={<DatasetRecordsPage key="places" kind="places" />} />
        <Route
          path="listings/create"
          element={<DatasetCreatePage key="listing-create" kind="listings" />}
        />
        <Route path="places/create" element={<DatasetCreatePage key="place-create" kind="places" />} />
        <Route path="listings/record/:id" element={<DatasetDetailPage kind="listings" />} />
        <Route path="places/record/:id" element={<DatasetDetailPage kind="places" />} />
        <Route path="import" element={<DatasetImportPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
