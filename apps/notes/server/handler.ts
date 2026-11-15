// What the backend may ask handler: notifications (needs.notify), runs of its jobs
// ([jobs.<name>]), the folders the person gave (needs.files).

/** The folders given for its files needs, by need: `files().notes`. */
export function files(): Record<string, string> {
  return JSON.parse(process.env.HANDLER_APP_FILES ?? "{}");
}

/** Tell a person (the owner by default): on the computer and, content-free, on their phones. */
export async function notify(title: string, opts: { body?: string; person?: string } = {}): Promise<void> {
  const [status, answer] = await call("POST", "/notify", { title, ...opts });
  if (status !== 200) throw new Error(`notify: ${answer.error ?? status}`);
}

export type Run = {
  id: string;
  job: string; // one of its [jobs.<name>]
  // what started it: this code (runJob), one of its actions and how the person asked it, or an
  // automation
  startedBy:
    | { by: "code" }
    | { by: "action"; action: string; via: "ask" | "try" | "nudge" }
    | { by: "automation"; automation: string };
  sessionId: string;
  state: "waiting" | "running" | "succeeded" | "failed" | "cancelled";
  at: string; // when it was started
  endedAt?: string; // once it ended
  result?: { status: "ok" | "attention" | "failed"; summary: string; [key: string]: unknown };
  error?: string; // failed: why
  thenError?: string; // its job's `then` route failed: why (never called again)
};

/** Start a run of one of its jobs (`[jobs.<job>]`), run by the Who works the person chose, with
 * its form's fields. Only while answering the owner's request: pass that request, whose
 * X-HANDLER-Start header lets it start. Its result also goes to the person's inbox when it ends. */
export async function runJob(
  request: Request,
  job: string,
  fields: Record<string, unknown> = {},
): Promise<Run> {
  const start = request.headers.get("x-handler-start");
  if (!start) throw new Error("runJob: only while answering the owner's request");
  const [status, answer] = await call("POST", "/runs", { job, fields, start });
  if (status !== 202) throw new Error(`runJob: ${answer.error ?? status}`);
  return answer as Run;
}

/** How a run goes now: poll it (every few seconds) until it is no longer waiting or running. */
export async function getRun(id: string): Promise<Run> {
  const [status, answer] = await call("GET", `/runs/${encodeURIComponent(id)}`);
  if (status !== 200) throw new Error(`getRun: ${answer.error ?? status}`);
  return answer as Run;
}

/** Stop a run that is waiting or running: it ends `cancelled`, and its job's `then` is not called. */
export async function cancelRun(id: string): Promise<Run> {
  const [status, answer] = await call("POST", `/runs/${encodeURIComponent(id)}/cancel`);
  if (status !== 200) throw new Error(`cancelRun: ${answer.error ?? status}`);
  return answer as Run;
}

/** One request to handler's socket: its status and its JSON answer. */
async function call(method: string, path: string, payload?: unknown): Promise<[number, Record<string, unknown>]> {
  const socket = process.env.HANDLER_APP_API;
  if (!socket) throw new Error("add `notify = true` or [jobs.<name>] to app.toml");
  const res = await fetch(`http://handler${path}`, {
    method,
    unix: socket,
    headers: { "content-type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  return [res.status, (await res.json().catch(() => ({}))) as Record<string, unknown>];
}
