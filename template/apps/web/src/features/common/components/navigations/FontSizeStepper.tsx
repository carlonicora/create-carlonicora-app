"use client";

import {
  applyRootFontSize,
  clampRootFontSize,
  readStoredRootFontSize,
  ROOT_FONT_SIZE_DEFAULT,
  ROOT_FONT_SIZE_MAX,
  ROOT_FONT_SIZE_MIN,
  ROOT_FONT_SIZE_STEP,
  storeRootFontSize,
} from "@/utils/rootFontSize";
import { Button } from "@carlonicora/nextjs-jsonapi/components";
import { MinusIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

/**
 * Sits next to ModeToggleSwitch in the user menu: both are display preferences
 * for this device. Steps <html>'s font-size, which scales every rem in the UI.
 *
 * The initial state is the default rather than the stored value so the server
 * and the first client render agree; the stored value is adopted in an effect.
 * The size itself is already correct at that point — the bootstrap script in
 * layout.tsx applied it before paint — so this only syncs the number shown.
 */
export function FontSizeStepper() {
  const t = useTranslations();
  const [size, setSize] = useState(ROOT_FONT_SIZE_DEFAULT);

  useEffect(() => {
    setSize(readStoredRootFontSize());
  }, []);

  const step = (delta: number) => {
    const next = clampRootFontSize(size + delta);
    if (next === size) return;

    setSize(next);
    applyRootFontSize(next);
    storeRootFontSize(next);
  };

  return (
    <div className="flex items-center gap-1">
      <Button
        variant="outline"
        size="icon-xs"
        disabled={size <= ROOT_FONT_SIZE_MIN}
        aria-label={t(`common.fontSize.decrease`)}
        onClick={() => step(-ROOT_FONT_SIZE_STEP)}
      >
        <MinusIcon />
      </Button>
      <span className="text-muted-foreground w-7 text-center text-xs tabular-nums">{size}</span>
      <Button
        variant="outline"
        size="icon-xs"
        disabled={size >= ROOT_FONT_SIZE_MAX}
        aria-label={t(`common.fontSize.increase`)}
        onClick={() => step(ROOT_FONT_SIZE_STEP)}
      >
        <PlusIcon />
      </Button>
    </div>
  );
}
