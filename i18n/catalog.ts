import messages from "../messages/de.json";
import { WORKSPACE_LOCALE } from "./locale";

// The complete canonical server catalog remains available to all server routes.
export const catalog = { locale: WORKSPACE_LOCALE, messages } as const;
