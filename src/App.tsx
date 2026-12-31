import type { ReactElement } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from './components/ToastContext.tsx';
import { WaterWaveProvider } from './components/WaterWaveOverlay.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ChatProvider } from './context/ChatContext.tsx';
import { LanguageProvider } from './context/LanguageContext.tsx';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { AppLayout } from './layouts/AppLayout.tsx';
import { AdminMentorPage } from './pages/AdminMentorPage.tsx';
import { AuthPage } from './pages/AuthPage.tsx';
import { ChatPage } from './pages/ChatPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { GroceryPantryPage } from './pages/GroceryPantryPage.tsx';
import { IngredientChefPage } from './pages/IngredientChefPage.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { MealPlannerPage } from './pages/MealPlannerPage.tsx';
import { NutritionPage } from './pages/NutritionPage.tsx';
import { RecipeDetailPage } from './pages/RecipeDetailPage.tsx';
import { RecipesPage } from './pages/RecipesPage.tsx';
import { SavedProfilePage } from './pages/SavedProfilePage.tsx';
import { VisionPage } from './pages/VisionPage.tsx';

function RequireAdmin({ children }: { children: ReactElement }) {
  const { user, authReady } = useAuth();
  if (!authReady) {
    return (
      <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
        Restoring session...
      </div>
    );
  }
  if (!user || user.role !== 'admin') {
    return <Navigate to="/app" replace />;
  }
  return children;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WaterWaveProvider>
        <ThemeProvider>
          <LanguageProvider>
            <AuthProvider>
            <ChatProvider>
              <ToastProvider>
                <BrowserRouter>
                  <Routes>
                    {/* Always land directly on the Chat Home Page of the User Dashboard */}
                    <Route path="/" element={<Navigate to="/app" replace />} />
                    <Route path="/welcome" element={<LandingPage />} />
                    <Route path="/auth" element={<AuthPage />} />
                    <Route path="/app" element={<AppLayout />}>
                      <Route index element={<ChatPage />} />
                      <Route path="chat" element={<ChatPage />} />
                      <Route path="chat/:conversationId" element={<ChatPage />} />
                      <Route path="ingredients" element={<IngredientChefPage />} />
                      <Route path="dashboard" element={<DashboardPage />} />
                      <Route path="recipes" element={<RecipesPage />} />
                      <Route path="recipes/:id" element={<RecipeDetailPage />} />
                      <Route path="meal-planner" element={<MealPlannerPage />} />
                      <Route path="nutrition" element={<NutritionPage />} />
                      <Route path="vision" element={<VisionPage />} />
                      <Route path="grocery" element={<GroceryPantryPage />} />
                      <Route path="saved" element={<SavedProfilePage />} />
                      <Route
                        path="mentor"
                        element={
                          <RequireAdmin>
                            <AdminMentorPage />
                          </RequireAdmin>
                        }
                      />
                      <Route
                        path="admin"
                        element={
                          <RequireAdmin>
                            <AdminMentorPage />
                          </RequireAdmin>
                        }
                      />
                    </Route>
                    <Route path="*" element={<Navigate to="/app" replace />} />
                  </Routes>
                </BrowserRouter>
              </ToastProvider>
            </ChatProvider>
            </AuthProvider>
          </LanguageProvider>
        </ThemeProvider>
      </WaterWaveProvider>
    </QueryClientProvider>
  );
}
