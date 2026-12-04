import { lazy, StrictMode, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import {
  api,
  sessionActions,
  store,
  useAppDispatch,
  useAppSelector,
  withRefreshLock,
} from "./state.js";
import { Landing } from "./entry.js";
import { Brand, Skeleton, ToastProvider } from "./ui.js";
import "./styles.css";

const Shell = lazy(() => import("./shell.js").then((module) => ({ default: module.Shell })));
const AuthPage = lazy(() =>
  import("./auth-page.js").then((module) => ({ default: module.AuthPage })),
);
document.documentElement.dataset.theme =
  localStorage.getItem("sentraops-theme") === "light" ? "light" : "dark";
const refresh = withRefreshLock(() =>
  fetch("/api/v1/auth/refresh", { method: "POST", credentials: "same-origin" }),
)
  .then(async (response) => (response.ok ? await response.json() : null))
  .catch(() => null);
function App() {
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.session.accessToken);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    void refresh.then((session) => {
      if (!active) return;
      if (session && !store.getState().session.user) dispatch(sessionActions.session(session));
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, [dispatch]);
  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(() => {
      void withRefreshLock(() =>
        dispatch(api.endpoints.write.initiate({ url: "/auth/refresh", method: "POST" })).unwrap(),
      )
        .then((data) =>
          dispatch(
            sessionActions.session(data as ReturnType<typeof sessionActions.session>["payload"]),
          ),
        )
        .catch(() => {});
    }, 13 * 60000);
    return () => window.clearTimeout(timer);
  }, [dispatch, token]);
  return (
    <Routes>
      <Route path="/" element={<Landing ready={ready} />} />
      <Route path="/login" element={<AuthPage key="login" mode="login" />} />
      <Route path="/signup" element={<AuthPage key="signup" mode="signup" />} />
      <Route path="/forgot-password" element={<AuthPage key="forgot" mode="forgot" />} />
      <Route path="/reset-password" element={<AuthPage key="reset" mode="reset" />} />
      <Route
        path="/*"
        element={
          <Suspense
            fallback={
              <main className="startup">
                <Brand />
                <Skeleton />
              </main>
            }
          >
            <Shell ready={ready} />
          </Suspense>
        }
      />
    </Routes>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Provider store={store}>
      <BrowserRouter>
        <ToastProvider>
          <Suspense
            fallback={
              <main className="startup">
                <Brand />
                <Skeleton />
              </main>
            }
          >
            <App />
          </Suspense>
        </ToastProvider>
      </BrowserRouter>
    </Provider>
  </StrictMode>,
);
