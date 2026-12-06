import "./globals.css";

export const metadata = {
  title: "AI-Powered Smart Energy Waste Management System",
  description:
    "Real-time IoT energy telemetry, PIR occupancy detection, AI anomaly alerts, and relay load control.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
