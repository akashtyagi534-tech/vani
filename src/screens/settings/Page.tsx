import type { ReactNode } from 'react';
import { TopBar } from '../../ui/kit';

export function SettingsPageShell({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="screen">
      <TopBar title={title} right={right} />
      {children}
    </div>
  );
}
