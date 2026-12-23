export default function Loading() {
  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center gap-4 bg-[#0B0F14] px-4 pt-20 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/logo.png" alt="Altered Combat" className="h-20 w-auto animate-pulse" />
      <p className="text-[#ECECEC]">Getting your dashboard ready&hellip;</p>
    </main>
  );
}
