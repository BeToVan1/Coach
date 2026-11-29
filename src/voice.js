const numbers =
  "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );

export function parseCommand(transcript) {
  const text = transcript
    .toLowerCase()
    .replace(/push[-‐‑]up/g, "push up")
    .replace(/[.!?,]/g, "")
    .replace(/\s+/g, " ")
    .trim();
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
  let enabled = false;
  function setEnabled(on) {
    enabled = on;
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
    if (enabled) feedback.textContent = "Listening for workout commands.";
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
      const command = parseCommand(result[0].transcript);
      if (command) run(command);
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
