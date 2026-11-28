'use client';
import * as Switch from '@radix-ui/react-switch';

// when on, every swap / reroute suggestion is sent to the van without a click
export function AutoSwitch({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[12px] text-ink-2" title="Send every suggestion to the van automatically">
      Auto
      <Switch.Root checked={checked} onCheckedChange={onChange}
        className="relative h-[18px] w-[30px] rounded-full bg-line-strong transition-colors duration-150 data-[state=checked]:bg-ok">
        <Switch.Thumb className="block size-[14px] translate-x-[2px] rounded-full bg-white shadow-sm transition-transform duration-150 data-[state=checked]:translate-x-[14px]" />
      </Switch.Root>
    </label>
  );
}
