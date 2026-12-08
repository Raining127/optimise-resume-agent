import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { GeneratePage } from './pages/GeneratePage';
import { KnowledgePage } from './pages/KnowledgePage';
import { OptimizePage } from './pages/OptimizePage';
import { ReviewPage } from './pages/ReviewPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to="/review" replace />} />
          <Route path="/review" element={<ReviewPage />} />
          <Route path="/optimize" element={<OptimizePage />} />
          <Route path="/generate" element={<GeneratePage />} />
          <Route path="/knowledge" element={<KnowledgePage />} />
          <Route path="*" element={<Navigate to="/review" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
