import { execSync } from "node:child_process";

export const compose = (args: string) =>
  execSync(`docker compose -f ../compose.yaml -p pm-e2e ${args}`, {
    stdio: "inherit",
    env: { ...process.env, PM_PORT: "8001" },
  });
