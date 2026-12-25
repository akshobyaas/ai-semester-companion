import { useEffect } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import AuthPage from "./pages/AuthPage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import CoursePage from "./pages/CoursePage.jsx";
import TopicPage from "./pages/TopicPage.jsx";
import QuizPage from "./pages/QuizPage.jsx";
import ChatPage from "./pages/ChatPage.jsx";
import AnalyticsPage from "./pages/AnalyticsPage.jsx";
import FlashcardsPage from "./pages/FlashcardsPage.jsx";
import RevisionPage from "./pages/RevisionPage.jsx";
import SettingsPage from "./pages/SettingsPage.jsx";
import NotFoundPage from "./pages/NotFoundPage.jsx";
import { authAPI } from "./api/client.js";
import { useAppStore } from "./store/useAppStore.js";

function ProtectedRoute({ children }) {
  const token = localStorage.getItem("access_token");
  const user = useAppStore((s) => s.user);
  const setUser = useAppStore((s) => s.setUser);

  // The token survives a page reload but the user in memory doesn't.
  useEffect(() => {
    if (token && !user) {
      authAPI.getMe().then((res) => setUser(res.data)).catch(() => {});
    }
  }, [token, user, setUser]);

  if (!token) return <Navigate to="/auth" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/auth" element={<AuthPage />} />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/course/:courseId"
        element={
          <ProtectedRoute>
            <CoursePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/course/:courseId/topic/:topicId"
        element={
          <ProtectedRoute>
            <TopicPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/course/:courseId/quiz"
        element={
          <ProtectedRoute>
            <QuizPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/course/:courseId/flashcards"
        element={
          <ProtectedRoute>
            <FlashcardsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/course/:courseId/chat"
        element={
          <ProtectedRoute>
            <ChatPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/course/:courseId/analytics"
        element={
          <ProtectedRoute>
            <AnalyticsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/course/:courseId/revision"
        element={
          <ProtectedRoute>
            <RevisionPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedRoute>
            <SettingsPage />
          </ProtectedRoute>
        }
      />

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
