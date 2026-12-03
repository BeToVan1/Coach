import lines from "./spoken-lines.json" with { type: "json" };

const clipsByText = new Map(
  Object.entries(lines).map(([id, text]) => [text, id]),
);

export function cueClip(headline) {
  // Rep indices can change when an athlete adds a manual marker.
  return clipsByText.get(headline.replace(/\brep \d+\b/g, "the reference rep"));
}

export function createCoachSpeaker(onChange) {
  let context;
  let active;
  async function unlock() {
    context ??= new AudioContext();
    return context.resume();
  }
  function stop() {
    if (!active) return;
    const playing = active;
    active = undefined;
    playing.request.abort();
    clearTimeout(playing.tail);
    if (playing.source) {
      playing.source.onended = null;
      playing.source.stop();
      playing.source.disconnect();
    }
    onChange();
  }
  async function play(id) {
    stop();
    if (!Object.hasOwn(lines, id)) return;
    const playing = { id, request: new AbortController() };
    active = playing;
    onChange(id);
    try {
      await unlock();
      if (active !== playing) return;
      const response = await fetch(`/coach-voice/${id}.mp3`, {
        signal: playing.request.signal,
      });
      if (!response.ok) throw new Error("Audio unavailable");
      const buffer = await context.decodeAudioData(
        await response.arrayBuffer(),
      );
      if (active !== playing) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.onended = () => {
        source.disconnect();
        playing.source = undefined;
        // Let the speaker echo decay before accepting another microphone command.
        playing.tail = setTimeout(() => {
          if (active === playing) stop();
        }, 180);
      };
      source.start();
      playing.source = source;
    } catch {
      if (active !== playing) return;
      stop();
      onChange(undefined, "Coach audio couldn't play. Try again.");
    }
  }
  return {
    play,
    stop,
    unlock,
    get current() {
      return active?.id;
    },
    get speaking() {
      return Boolean(active);
    },
  };
}
