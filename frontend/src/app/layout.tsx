import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Polyglot Analytics | Real-Time User Behavior Dashboard',
  description: 'AI-powered analytics engine that tracks live user behavior and predicts churn',
  icons: {
    icon: '/favicon.ico',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
      </body>
    </html>
  )
}
