import { defineConfig } from 'vitest/config';

// Of all else vitest's own defaults hold. Why the tests give way: lib/sim/breathe.ts.
export default defineConfig({ test: { setupFiles: ['lib/sim/breathe.ts'] } });
