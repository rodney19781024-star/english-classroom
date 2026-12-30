// A single outage can trigger two independent sequences of reconnect events.
// Stop the microphone immediately on the first loss. Wait for both rooms to
// stay connected before allowing another verified period to begin.
export function channelRecovery(connected, resume, onDelay) {
  let timer,
    prompt,
    pending = false,
    closed = false;
  return {
    pending: () => pending,
    interrupt() {
      if (closed) return false;
      clearTimeout(timer);
      if (pending) return false;
      pending = true;
      if (onDelay)
        prompt = setTimeout(() => {
          if (pending && !closed && !connected()) onDelay();
        }, 8000);
      return true;
    },
    connected() {
      if (!pending || closed) return;
      clearTimeout(timer);
      if (!connected()) return;
      timer = setTimeout(() => {
        if (closed || !pending || !connected()) return;
        clearTimeout(prompt);
        pending = false;
        resume();
      }, 1200);
    },
    close() {
      closed = true;
      pending = false;
      clearTimeout(prompt);
      clearTimeout(timer);
    },
  };
}

// The first report often coincides with the browser going offline. Never
// confirm a new period until the API acknowledges the previous interruption.
// A receipt belongs to this connection and this interruption only.
export function reportInterruptions(send) {
  let last,
    closed = false;
  async function attempt(entry) {
    await send();
    entry.acknowledged = true;
  }
  function mark() {
    if (closed) return;
    const previous = last;
    const entry = { acknowledged: false };
    last = entry;
    entry.first = (async () => {
      if (previous) {
        await previous.first;
        await previous.retry?.catch(() => {});
      }
      if (!closed && last === entry) await attempt(entry);
    })().catch(() => {});
  }
  async function confirm() {
    const entry = last;
    if (!entry) return !closed;
    await entry.first;
    if (closed || last !== entry) return false;
    if (!entry.acknowledged) {
      entry.retry ??= attempt(entry).finally(() => {
        entry.retry = undefined;
      });
      await entry.retry;
    }
    return !closed && last === entry;
  }
  return {
    mark,
    confirm,
    pending: () => !!last && !last.acknowledged,
    close: () => {
      closed = true;
      last = undefined;
    },
  };
}
