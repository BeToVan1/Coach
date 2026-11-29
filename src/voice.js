const numbers =
  "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );

function normalizeSpeech(transcript) {
  return transcript
    .toLowerCase()
    .replace(/push[-‐‑]up/g, "push up")
    .replace(/[.!?,:;—–]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseCommand(transcript) {
  const text = normalizeSpeech(transcript);
  const start =
    /^start (?:a |the )?(?:(squat|push ?up|power clean|other) )?set$/.exec(
      text,
    );
  if (start) {
    const exercise = {
      squat: "squat",
      pushup: "push-up",
      "push up": "push-up",
      "power clean": "power-clean",
      other: "other",
    }[start[1]];
    return { action: "start", exercise };
  }
  if (/^(end|stop) (the )?set$/.test(text)) return { action: "end" };
  const replay = /^replay rep (\d+|[a-z]+)$/.exec(text);
  if (replay) {
    const number = Number(replay[1]) || numbers.indexOf(replay[1]) + 1;
    if (Number.isSafeInteger(number) && number > 0)
      return { action: "replay", number };
  }
  return null;
}

export function setupVoice(button, feedback, run) {
  const Recognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    button.disabled = true;
    feedback.textContent = "Voice commands are unavailable in this browser.";
    return;
  }
  const recognition = new Recognition();
  recognition.lang = "en-US";
  recognition.continuous = true;
  recognition.interimResults = false;
  const standby = "Listening for “Hey Coach”.";
  const commandWindowMs = 8000;
  let enabled = false;
  let deadline = 0;
  let wakeTimer;

  function clearWake() {
    clearTimeout(wakeTimer);
    deadline = 0;
  }

  function hear(transcript) {
    const text = normalizeSpeech(transcript);
    if (!text) return;
    const wake = /^hey coach(?: (.*))?$/.exec(text);
    if (!wake && Date.now() >= deadline) return;
    clearWake();
    if (wake && !wake[1]) {
      deadline = Date.now() + commandWindowMs;
      feedback.textContent = "Listening for your command…";
      wakeTimer = setTimeout(() => {
        clearWake();
        feedback.textContent = standby;
      }, commandWindowMs);
      return;
    }
    const command = parseCommand(wake ? wake[1] : text);
    if (!command) {
      feedback.textContent = "Command unclear. Say “Hey Coach” to try again.";
      return;
    }
    feedback.textContent = standby;
    run(command);
  }

  function setEnabled(on) {
    enabled = on;
    if (!on) clearWake();
    button.setAttribute("aria-pressed", String(on));
    button.textContent = on ? "Turn voice off" : "Enable voice";
  }
  function listen() {
    try {
      recognition.start();
    } catch {
      setEnabled(false);
      feedback.textContent = "Voice could not start. Try enabling it again.";
    }
  }
  recognition.onstart = () => {
    if (enabled && !deadline) feedback.textContent = standby;
  };
  recognition.onend = () => {
    if (enabled) listen();
  };
  recognition.onerror = ({ error }) => {
    if (!enabled || error === "no-speech") return;
    setEnabled(false);
    feedback.textContent = "Voice stopped (" + error + ").";
  };
  recognition.onresult = (event) => {
    if (!enabled) return;
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      if (!result.isFinal) continue;
      hear(result[0].transcript);
    }
  };
  button.onclick = () => {
    setEnabled(!enabled);
    if (enabled) listen();
    else {
      recognition.abort();
      feedback.textContent = "Voice is off.";
    }
  };
}
