import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUpRight, BookOpen, Radio, ScanLine, ShieldCheck } from "lucide-react";
import type { AuthPayload, DemoAvailability } from "../../../packages/shared/contracts.js";
import {
  api,
  apiError,
  sessionActions,
  useAppDispatch,
  useAppSelector,
  useRead,
  useWrite,
} from "./state.js";
import { Brand, Problem } from "./ui.js";

export function DemoButton({ secondary = false }: { secondary?: boolean }) {
  const [write, result] = useWrite();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const capability = useRead<DemoAvailability>("/demo/availability");
  const [error, setError] = useState("");
  if (capability.data?.enabled === false) return null;
  async function enter() {
    setError("");
    try {
      const auth = (await write({
        url: "/demo/session",
        method: "POST",
        timeout: 60000,
      }).unwrap()) as AuthPayload;
      dispatch(api.util.resetApiState());
      localStorage.removeItem("sentraops-workspace");
      dispatch(sessionActions.session(auth));
      navigate("/overview");
    } catch (error) {
      setError(
        typeof error === "object" &&
          error !== null &&
          "status" in error &&
          error.status === "TIMEOUT_ERROR"
          ? "Preparing the demo took longer than expected. Try again in a moment."
          : apiError(error),
      );
    }
  }
  return (
    <div className="demo-entry">
      <button
        className={"button " + (secondary ? "secondary" : "primary")}
        onClick={() => void enter()}
        disabled={result.isLoading}
      >
        <Radio size={17} />
        {result.isLoading ? "Preparing demo workspace…" : "Explore live demo"}
      </button>
      {error && <Problem message={error} />}
    </div>
  );
}
export function Landing({ ready }: { ready: boolean }) {
  const signedIn = useAppSelector((state) => Boolean(state.session.user));
  const { data: demo } = useRead<DemoAvailability>("/demo/availability");
  return (
    <div className="landing">
      <header className="marketing-head">
        <Link to="/" aria-label="SentraOps home">
          <Brand />
        </Link>
        <nav aria-label="Site">
          <a href="#workflow">Workflow</a>
          <a href="https://github.com/Harshith1104/SentraOps">GitHub</a>
          <a href="/api/docs/" target="_blank" rel="noreferrer">
            API docs
          </a>
        </nav>
        <div className="actions">
          {signedIn ? (
            <Link to="/overview" className="button primary">
              Open workspace
            </Link>
          ) : (
            !demo?.dedicated && (
              <>
                <Link to="/login" className="button ghost">
                  Sign in
                </Link>
                <Link to="/signup" className="button secondary">
                  Create account
                </Link>
              </>
            )
          )}
        </div>
      </header>
      <main className="landing-main">
        <section className="intro">
          <div className="hero-copy">
            <div className="hero-label">Observability / Incident response</div>
            <h1>
              <span>Incident response</span> <em>with evidence.</em>
            </h1>
            <p>
              Trace a failing request across services, check each AI finding against its source,
              then verify and replay a human-approved recovery.
            </p>
            <div className="actions">
              {signedIn ? (
                <Link className="button primary" to="/overview">
                  Open workspace <ArrowUpRight size={16} />
                </Link>
              ) : (
                <>
                  <DemoButton />
                  {!demo?.dedicated && (
                    <Link className="button secondary" to="/signup">
                      Create workspace
                    </Link>
                  )}
                </>
              )}
            </div>
            {!signedIn && demo?.enabled !== false && (
              <small>
                {ready
                  ? demo?.dedicated
                    ? "Explore simulated telemetry in your own one-hour workspace."
                    : "The live demo runs in a private workspace with simulated telemetry."
                  : "Checking your session…"}
              </small>
            )}
          </div>
          <figure className="command-preview">
            <figcaption>
              <Radio size={15} /> Operations overview <span>Simulated workspace</span>
            </figcaption>
            <img
              src="/command-preview-800.webp"
              srcSet="/command-preview-480.webp 480w, /command-preview-800.webp 800w, /command-preview-1200.webp 1200w"
              sizes="(max-width: 650px) calc(100vw - 36px), 56vw"
              width="1200"
              height="750"
              alt="SentraOps overview showing request activity, service health, and incidents requiring attention"
              fetchPriority="high"
            />
          </figure>
        </section>
        <ul className="landing-proof" aria-label="Verified engineering work">
          <li>
            <a href="https://github.com/Harshith1104/SentraOps/blob/main/docs/AI_EVALUATION_RESULTS.md">
              <BookOpen size={16} /> MiniLM retrieval benchmark <ArrowUpRight size={13} />
            </a>
          </li>
          <li>
            <a href="https://github.com/Harshith1104/SentraOps/blob/main/docs/DEMO_GUIDE.md">
              <ScanLine size={16} /> Cited investigation and replay <ArrowUpRight size={13} />
            </a>
          </li>
          <li>
            <a href="https://github.com/Harshith1104/SentraOps/actions">
              <ShieldCheck size={16} /> ARM64 deployment checks <ArrowUpRight size={13} />
            </a>
          </li>
        </ul>
        <section className="landing-workflow" id="workflow" aria-label="Platform workflow">
          <div>
            <ScanLine size={20} />
            <h2>Observe and detect</h2>
            <p>
              See request health, SLO burn, and deployment changes in the same operational window.
            </p>
          </div>
          <div>
            <BookOpen size={20} />
            <h2>Trace and investigate</h2>
            <p>
              Follow the failing span, map dependent services, and check diagnoses against cited
              logs and runbooks.
            </p>
          </div>
          <div>
            <ShieldCheck size={20} />
            <h2>Approve and replay</h2>
            <p>
              Approve a predefined demo recovery, verify healthy requests, and replay the stored
              decisions and outcomes.
            </p>
          </div>
        </section>
      </main>
      <footer className="marketing-footer">
        <Brand compact />
        <span>SentraOps</span>
        <nav aria-label="Footer">
          <a href="https://github.com/Harshith1104/SentraOps">GitHub</a>
          <a href="/api/docs/" target="_blank" rel="noreferrer">
            API docs
          </a>
        </nav>
      </footer>
    </div>
  );
}
