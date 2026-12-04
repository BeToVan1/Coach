const el = (id) => document.getElementById(id);
let script;
function loadGoogle() {
  if (!script)
    script = new Promise((resolve, reject) => {
      const tag = document.createElement("script");
      tag.src = "https://accounts.google.com/gsi/client";
      tag.onload = resolve;
      tag.onerror = () => {
        tag.remove();
        script = null;
        reject(
          new Error(
            "Google sign-in could not load. Reopen the sync panel to retry.",
          ),
        );
      };
      document.head.append(tag);
    });
  return script;
}

async function account(body) {
  const res = await fetch("/api/account", {
    method: body ? "POST" : "GET",
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    headers: body
      ? { "Content-Type": "application/json", "X-Coach-Account": "1" }
      : {},
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

export function setupGoogleAccount({
  legacyKey,
  onConfig,
  onLogin,
  onExpired,
}) {
  const panel = el("cloud-panel"),
    button = el("google-signin"),
    claim = el("claim-journal"),
    message = el("account-message");
  let pending,
    initialized = false,
    loading = false;
  async function login(credential, key) {
    try {
      const { status, data } = await account({ credential, key });
      if (status === 409 && data.claim) {
        pending = credential;
        claim.hidden = false;
        claim.elements.key.value = legacyKey() || "";
        message.textContent =
          "Link your existing journal to " +
          data.email +
          "? This uses your original access key once.";
      } else if (status === 200 && data.email) {
        pending = null;
        claim.reset();
        claim.hidden = true;
        button.hidden = true;
        message.textContent = "Signed in as " + data.email + ".";
        await onLogin(data.email);
      } else if (data.error === "key")
        message.textContent =
          "That key did not match the journal. Check the original key and try again.";
      else {
        pending = null;
        claim.hidden = true;
        message.textContent =
          data.error === "owner"
            ? "This Google account does not own this journal. Choose the account you linked."
            : "Sign-in could not be verified. Choose your Google account again.";
      }
    } catch {
      message.textContent =
        "Could not reach Coach. Reopen the sync panel to retry.";
    }
  }
  async function refresh() {
    if (loading) return;
    loading = true;
    try {
      const { status, data } = await account();
      if (status !== 200 || !Object.hasOwn(data, "clientId")) return;
      onConfig(Boolean(data.clientId));
      if (data.email) {
        button.hidden = true;
        message.textContent = "Signed in as " + data.email + ".";
        onLogin(data.email);
        return;
      }
      onExpired();
      if (!data.clientId || !panel.open) return;
      button.hidden = false;
      if (initialized) return;
      await loadGoogle();
      window.google.accounts.id.initialize({
        client_id: data.clientId,
        callback: ({ credential }) => login(credential),
      });
      window.google.accounts.id.renderButton(button, {
        theme: "outline",
        size: "large",
        text: "signin_with",
      });
      initialized = true;
    } catch {
      message.textContent =
        "Could not load Google sign-in. Reopen the sync panel to retry.";
    } finally {
      loading = false;
    }
  }
  claim.onsubmit = async (event) => {
    event.preventDefault();
    if (!pending) return;
    claim.querySelector("button").disabled = true;
    try {
      await login(pending, claim.elements.key.value.trim());
    } finally {
      claim.querySelector("button").disabled = false;
    }
  };
  panel.addEventListener("toggle", () => {
    if (panel.open) refresh();
  });
  return {
    refresh,
    async logout() {
      const { status } = await account({ action: "logout" });
      if (status !== 204)
        throw new Error("Could not sign out. Reconnect and try again.");
      pending = null;
      claim.reset();
      claim.hidden = true;
      message.textContent = "";
      window.google?.accounts.id.disableAutoSelect();
    },
  };
}
