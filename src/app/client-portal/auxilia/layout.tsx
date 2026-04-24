import Image from 'next/image';
import { ReactNode } from 'react';

export default function ClientPortalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen w-full bg-slate-50 dark:bg-slate-900">
      <header className="bg-background shadow-sm border-b">
        <div className="container mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex h-16 items-center justify-between">
                <div className="flex items-center gap-4">
                     <Image
                        src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31"
                        alt="YOTESALVO.CL Logo"
                        width={150}
                        height={40}
                        priority
                        className="dark:invert"
                    />
                    <div className="h-6 w-px bg-border" />
                    <span className="font-semibold text-muted-foreground">Portal Corporativo</span>
                </div>
            </div>
        </div>
      </header>
      <main className="container mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
        {children}
      </main>
    </div>
  );
}
