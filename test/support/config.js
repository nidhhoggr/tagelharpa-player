// Test-only config: the dev config with debug logging silenced.
import dev from "../../src/js/config/config.dev";

export default { ...dev, shouldDebug: false };
