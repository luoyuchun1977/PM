import { compose } from "./compose";

export default function globalTeardown() {
  compose("down -v");
}
