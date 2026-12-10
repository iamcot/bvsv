import { BRAND } from '@bvsv/ui';

export default function Home() {
  return (
    <main className="grid min-h-dvh place-items-center">
      <div className="text-center">
        <h1 className="text-2xl font-extrabold text-brand-700">{BRAND.name}</h1>
        <p className="mt-2 font-mono text-xs tracking-widest text-stone-500 uppercase">Hệ thống chấm công</p>
      </div>
    </main>
  );
}
