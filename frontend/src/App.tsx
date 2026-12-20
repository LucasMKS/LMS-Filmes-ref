import { PagePosition } from './hooks/usePagePosition';
import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';

import { ProfileProvider } from './hooks/useProfile';
import { Navbar } from './components/Navbar';
import { InstallButton } from './components/Pwa';
const ProfilePage = React.lazy(() => import('./pages/ProfilePage'));
const HomePage = React.lazy(() => import('./pages/HomePage').then(m => ({ default: m.HomePage })));
const MovieDetailsPage = React.lazy(() => import('./pages/MovieDetailsPage').then(m => ({ default: m.MovieDetailsPage })));
const SeriesPage = React.lazy(() => import('./pages/SeriesPage').then(m => ({ default: m.SeriesPage })));
const SerieDetailsPage = React.lazy(() => import('./pages/SerieDetailsPage').then(m => ({ default: m.SerieDetailsPage })));
const SeasonDetailsPage = React.lazy(() => import('./pages/SeasonDetailsPage').then(m => ({ default: m.SeasonDetailsPage })));
const ActorsPage = React.lazy(() => import('./pages/ActorsPage').then(m => ({ default: m.ActorsPage })));
const ActorDetailsPage = React.lazy(() => import('./pages/ActorDetailsPage').then(m => ({ default: m.ActorDetailsPage })));
const WatchlistPage = React.lazy(() => import('./pages/WatchlistPage').then(m => ({ default: m.WatchlistPage })));
const FavoritesPage = React.lazy(() => import('./pages/FavoritesPage').then(m => ({ default: m.FavoritesPage })));
const RecommendationsPage = React.lazy(() => import('./pages/RecommendationsPage'));
const RetrospectivePage = React.lazy(() => import('./pages/RetrospectivePage'));
const HistoryPage = React.lazy(() => import('./pages/HistoryPage'));
const DashboardPage = React.lazy(() => import('./pages/DashboardPage').then(m => ({ default:m.DashboardPage })));
const RatingsPage = React.lazy(() => import('./pages/RatingsPage').then(m => ({ default: m.RatingsPage })));
const ListsPage = React.lazy(() => import('./pages/ListsPage').then(m => ({ default: m.ListsPage })));
const ListDetailsPage = React.lazy(() => import('./pages/ListDetailsPage').then(m => ({ default: m.ListDetailsPage })));
const LoginPage = React.lazy(() => import('./pages/LoginPage').then(m => ({ default: m.LoginPage })));
const RegisterPage = React.lazy(() => import('./pages/RegisterPage').then(m => ({ default: m.RegisterPage })));
const ResetPasswordPage = React.lazy(() => import('./pages/ResetPasswordPage').then(m => ({ default: m.ResetPasswordPage })));

import { useAuthStore } from './store/useAuthStore';
import { useUserRatingsStore } from './store/useUserRatingsStore';
import { useFavoritesStore } from './store/useFavoritesStore';
import { useWatchlistStore } from './store/useWatchlistStore';
import Cookies from 'js-cookie';
import { Film } from 'lucide-react';
import { PageBoundary } from './components/PageBoundary';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 1000 * 60 * 5, // 5 min
    },
  },
});

// Protected Route Guard
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname, search } = useLocation();
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{from: pathname + search}} replace />;
  }
  return <>{children}</>;
};

// Footer Component
const Footer: React.FC = () => {
  const logged = useAuthStore(s => s.isAuthenticated);
  return (
    <footer className="border-t border-zinc-800 bg-zinc-950/80 py-8 mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-zinc-400">
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-lg bg-amber-500/10 text-amber-300 flex items-center justify-center font-bold">
            <Film className="w-3.5 h-3.5" />
          </div>
          <span className="font-semibold text-zinc-300">LMS<span className="text-amber-300">Filmes</span></span>
          <span className="hidden sm:inline text-zinc-600">•</span>
          <span className="hidden sm:inline">Catálogo e Recomendações de Cinema e Séries</span>
        </div>
        {!logged && <InstallButton />}
        <p className="text-center md:text-right">
          Dados fornecidos via{' '}
          <a
            href="https://www.themoviedb.org/"
            target="_blank"
            rel="noreferrer"
            className="text-amber-300 hover:text-amber-200 hover:underline"
          >
            TMDB API
          </a>
          . Este produto usa a API do TMDB mas não é endossado ou certificado pelo TMDB.
        </p>
      </div>
    </footer>
  );
};

// Estas páginas têm consultas próprias e não precisam baixar a biblioteca completa.
function LibraryBootstrap() {
  const {pathname} = useLocation();
  const summaryOnly = /^\/(estatisticas|dashboard|historico|para-voce|perfil|retrospectiva|listas)\/?$/i.test(pathname);
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  const fetchRatings = useUserRatingsStore(state => state.fetchRatings);
  // Estas páginas já alimentam a store com a resposta da própria lista.
  const favoritesPage = /^\/favoritos\/?$/i.test(pathname);
  const watchlistPage = /^\/watchlist\/?$/i.test(pathname);
  const fetchFavorites = useFavoritesStore(state => state.fetchFavorites);
  const fetchWatchlist = useWatchlistStore(state => state.fetchWatchlist);


  useEffect(() => {
    if (!isAuthenticated) queryClient.clear();
    if (isAuthenticated && !summaryOnly) {
      fetchRatings();
      if (!favoritesPage) fetchFavorites();
      if (!watchlistPage) fetchWatchlist();
    }
  }, [isAuthenticated, summaryOnly, favoritesPage, watchlistPage, fetchRatings, fetchFavorites, fetchWatchlist]);

  return null;
}

export const App: React.FC = () => {
  const token = useAuthStore(s => s.token);
  useEffect(() => {
    const initialCookie = Cookies.get('auth_token') || null;
    const check = () => {
      if (!document.hidden && (Cookies.get('auth_token') || null) !== (token || initialCookie)) {
        window.location.reload();
      }
    };
    const storage = (event:StorageEvent) => {
      if (!event.key || event.key === 'user_data') check();
    };
    window.addEventListener('storage',storage);
    window.addEventListener('pageshow',check);
    document.addEventListener('visibilitychange',check);
    return () => {
      window.removeEventListener('storage',storage);
      window.removeEventListener('pageshow',check);
      document.removeEventListener('visibilitychange',check);
    };
  },[token]);
  return (
    <QueryClientProvider client={queryClient}>
      <ProfileProvider>
      <BrowserRouter>
        <PagePosition />
        <LibraryBootstrap />
        <div className="min-h-screen flex flex-col bg-zinc-950 text-zinc-100 selection:bg-amber-500/30 selection:text-amber-300 font-sans antialiased w-full max-w-full overflow-x-hidden">
          <Navbar />
          <main id="conteudo" tabIndex={-1} className="flex-1 w-full max-w-full min-w-0">
            <PageBoundary>
            <React.Suspense fallback={<p className="p-8 text-zinc-300" role="status">Carregando página…</p>}>
            <Routes>
              {/* Public Media Catalog */}
              <Route path="/" element={<HomePage />} />
              <Route path="/filmes" element={<HomePage />} />
              <Route path="/filmes/:id" element={<MovieDetailsPage />} />
              <Route path="/series" element={<SeriesPage />} />
              <Route path="/series/:id" element={<SerieDetailsPage />} />
              <Route path="/series/:id/season/:seasonNumber" element={<SeasonDetailsPage />} />
              <Route path="/atores" element={<Navigate to="/listas/atores" replace />} />
              <Route path="/atores/:id" element={<ActorDetailsPage />} />

              {/* Protected User Routes */}
              <Route
                path="/watchlist"
                element={
                  <ProtectedRoute>
                    <WatchlistPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/favoritos"
                element={
                  <ProtectedRoute>
                    <FavoritesPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/perfil" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
              <Route path="/para-voce" element={<ProtectedRoute><RecommendationsPage /></ProtectedRoute>} />
              <Route path="/retrospectiva" element={<ProtectedRoute><RetrospectivePage /></ProtectedRoute>} />
              <Route path="/historico" element={<ProtectedRoute><HistoryPage /></ProtectedRoute>} />
              <Route path="/estatisticas" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
              <Route path="/dashboard" element={<Navigate to="/estatisticas" replace />} />
              <Route
                path="/avaliados"
                element={
                  <ProtectedRoute>
                    <RatingsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/listas"
                element={
                  <ProtectedRoute>
                    <ListsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/listas/:id"
                element={
                  <ProtectedRoute>
                    <ListDetailsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/listas/atores"
                element={
                  <ProtectedRoute>
                    <ActorsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/listas/atores/:id"
                element={
                  <ProtectedRoute>
                    <ActorsPage />
                  </ProtectedRoute>
                }
              />

              {/* Auth Routes */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/cadastro" element={<RegisterPage />} />
              <Route path="/recuperar-senha" element={<ResetPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />

              {/* Catch-all redirect */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </React.Suspense>
            </PageBoundary>
          </main>
          <Footer />
        </div>
        <Toaster position="bottom-right" richColors theme="dark" />
      </BrowserRouter>
      </ProfileProvider>
    </QueryClientProvider>
  );
};
