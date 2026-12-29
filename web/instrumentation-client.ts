/**
Next runs this file before hydration, so before the router listens to the history.
*/
import { watchHistory } from "./ui/shell/history-gate.ts";

watchHistory();
