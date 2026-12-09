import { useState, type FormEvent } from "react";
import { sendFeedback, STATIC } from "../api.ts";

export function FeedbackForm({ comparisonId, onClose }: { comparisonId?: string; onClose: () => void }) {
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [rating, setRating] = useState<number | undefined>();
  const [website, setWebsite] = useState(""); // honeypot
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const [issueUrl, setIssueUrl] = useState("");

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setState("sending");
    try {
      const r = await sendFeedback({ message, email: email || undefined, rating, comparisonId, website });
      if ("issueUrl" in r) {
        setIssueUrl(r.issueUrl);
        window.open(r.issueUrl, "_blank", "noopener");
      }
      setState("done");
    } catch (e) {
      setError((e as Error).message);
      setState("error");
    }
  }

  return (
    <div className="modal" role="dialog" aria-label="Send feedback">
      <form className="card" onSubmit={submit} data-testid="feedback-form">
        <h3>What would make this more useful?</h3>
        {state === "done" ? (
          <>
            <p data-testid="feedback-done">
              {issueUrl ? (
                <>
                  This static demo has no server, so feedback goes to a GitHub issue.{" "}
                  <a href={issueUrl} target="_blank" rel="noopener">
                    Open it
                  </a>{" "}
                  if a tab didn't open.
                </>
              ) : (
                "Thanks, your feedback was saved."
              )}
            </p>
            <button type="button" onClick={onClose}>
              Close
            </button>
          </>
        ) : (
          <>
            <label>
              Feedback
              <textarea
                required
                maxLength={4000}
                rows={5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="What were you trying to compare? What was missing or confusing?"
              />
            </label>
            <div className="ratings" role="radiogroup" aria-label="rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  type="button"
                  key={n}
                  className={rating === n ? "on" : ""}
                  aria-pressed={rating === n}
                  onClick={() => setRating(n)}
                >
                  {n}
                </button>
              ))}
              <span className="muted">how useful (1-5)</span>
            </div>
            {!STATIC && (
              <label>
                Email (optional, only if you want a reply)
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
            )}
            <input
              className="hp"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              name="website"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
            {state === "error" && <p className="err">{error}</p>}
            <div className="row">
              <button type="submit" disabled={state === "sending" || !message.trim()}>
                {STATIC ? "Continue on GitHub" : "Send"}
              </button>
              <button type="button" className="ghost" onClick={onClose}>
                Cancel
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
