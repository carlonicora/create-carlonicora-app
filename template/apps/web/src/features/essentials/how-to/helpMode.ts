import { HELP_MODES, type HelpMode } from "@carlonicora/nextjs-jsonapi/help/server";

/** Narrows a URL segment to one of the library's help modes. */
export function isHelpMode(mode: string): mode is HelpMode {
  return (HELP_MODES as readonly string[]).includes(mode);
}
