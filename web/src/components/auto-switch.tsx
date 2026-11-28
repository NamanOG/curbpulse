'use client';
import * as Switch from '@radix-ui/react-switch';

// when on, every swap / reroute suggestion is sent to the van without a click
export function AutoSwitch({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[12px] text-fg-muted">
      Auto-send
      <Switch.Root checked={checked} onCheckedChange={onChange}
        className="relative h-[18px] w-[30px] rounded-full bg-line-strong transition-colors duration-150 data-[state=checked]:bg-kerb">
        <Switch.Thumb className="block size-[14px] translate-x-[2px] rounded-full bg-fg transition-transform duration-150 data-[state=checked]:translate-x-[14px] data-[state=checked]:bg-kerb-ink" />
      </Switch.Root>
    </label>
  );
}
