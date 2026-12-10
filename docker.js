import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import fs, { ensureDir } from "fs-extra";

const __dirname = dirname(fileURLToPath(import.meta.url));

const dist = join(__dirname, "dist/app/bin");

await ensureDir(dist);

// Starts Xvfb directly instead of via xvfb-run, so that xtratiler replaces this
// shell and receives signals from tini. xvfb-run would swallow them.
const wrapper = `#!/bin/bash
Xvfb :99 -screen 0 1280x1024x24 -nolisten tcp >/dev/null 2>&1 &
for i in $(seq 50); do [ -e /tmp/.X11-unix/X99 ] && break; sleep 0.1; done
export DISPLAY=:99
export NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt
exec /app/bin/xtratiler "$@"
`;

await fs.writeFile(join(dist, "xt"), wrapper, { mode: 0o755 });
