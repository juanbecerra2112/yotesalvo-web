export default function WasherLayout({
    children,
  }: {
    children: React.ReactNode;
  }) {
    return (
      <div className="min-h-screen w-full bg-background font-sans antialiased">
        <div className="container mx-auto max-w-2xl">
            {children}
        </div>
      </div>
    );
  }
  