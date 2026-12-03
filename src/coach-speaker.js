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
    for (const source of playing.sources) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    onChange();
  }
  async function play(line) {
    stop();
    const ids = Array.isArray(line) ? line : [line];
    if (!ids.length || ids.some((id) => !Object.hasOwn(lines, id))) return;
    const playing = {
      id: ids[0],
      sources: new Set(),
      request: new AbortController(),
    };
    active = playing;
    onChange(playing.id);
    try {
      await unlock();
      if (active !== playing) return;
      const buffers = new Map();
      await Promise.all(
        [...new Set(ids)].map(async (id) => {
          const response = await fetch(`/coach-voice/${id}.mp3`, {
            signal: playing.request.signal,
          });
          if (!response.ok) throw new Error("Audio unavailable");
          buffers.set(
            id,
            await context.decodeAudioData(await response.arrayBuffer()),
          );
        }),
      );
      if (active !== playing) return;
      let when = context.currentTime;
      for (const id of ids) {
        const source = context.createBufferSource();
        source.buffer = buffers.get(id);
        source.connect(context.destination);
        playing.sources.add(source);
        source.onended = () => {
          source.disconnect();
          playing.sources.delete(source);
          if (!playing.sources.size && active === playing) {
            playing.tail = setTimeout(() => {
              if (active === playing) stop();
            }, 180);
          }
        };
        source.start(when);
        when += source.buffer.duration;
      }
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
