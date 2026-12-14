import { compose } from "./compose";

export default async function globalSetup() {
  compose("down -v");
  compose("up --build -d");
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      if ((await fetch("http://127.0.0.1:8001/api/health")).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("E2E server did not become healthy on port 8001.");
}
