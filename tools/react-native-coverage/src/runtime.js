export function createRuntime({ native, getCoverage }) {
  let busy = false;

  return async function respondToRequest() {
    if (busy) return;
    busy = true;
    try {
      const requestId = await native.readRequest();
      if (!requestId) return;
      await native.respond(requestId, JSON.stringify(getCoverage() ?? null));
    } finally {
      busy = false;
    }
  };
}
