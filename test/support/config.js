// Test-only config: the dev config with debug logging silenced. The shared player tests build
// their player with the sackpipa instrument (see makePlayer), so they get its instrument config
// here, not this app's.
import dev from "../../src/js/config/config.dev";
import sackpipaInstrumentConfig from "./sackpipaConfig";

export default { ...dev, shouldDebug: false, instrument: sackpipaInstrumentConfig };
