import React from 'react';

// This layout provides a clean slate for the report page,
// overriding the main admin layout to remove the sidebar and other UI elements.
// This makes it suitable for printing or converting to a PDF.
export default function ReportLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
