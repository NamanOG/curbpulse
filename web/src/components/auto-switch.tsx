'use client';
import * as Switch from '@radix-ui/react-switch';

// when on, every swap or reroute is sent to the van without a tap
export function AutoSwitch({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex shrink-0 cursor-pointer items-center gap-2 text-[12px] text-cream-2" title="Send every suggestion to the van by itself">
      Autopilot
      <Switch.Root checked={checked} onCheckedChange={onChange}
        className="relative h-[20px] w-[34px] rounded-full bg-night-3 ring-1 ring-rule-strong transition-colors duration-150 data-[state=checked]:bg-kerb data-[state=checked]:ring-kerb">
        <Switch.Thumb className="block size-[14px] translate-x-[3px] rounded-full bg-cream shadow-sm transition-transform duration-150 data-[state=checked]:translate-x-[17px] data-[state=checked]:bg-kerb-ink" />
      </Switch.Root>
    </label>
  );
}
