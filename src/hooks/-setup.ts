import { beforeEach } from "vitest";

beforeEach(() => {
  // Each component test starts in a new dashboard tab.
  sessionStorage.clear();
});
