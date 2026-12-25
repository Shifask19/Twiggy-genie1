import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Twiggy Genie 🧞',
  description: 'Order food from any AI assistant, over MCP',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#0f0f1a] text-gray-100 antialiased">
        {children}
      </body>
    </html>
  );
}
