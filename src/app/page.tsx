import Link from "next/link";

const steps = [
  { emoji: "📱", title: "Guests scan", text: "One sticker per table. No app, no login, just a name." },
  { emoji: "🍛", title: "The kitchen cooks", text: "Everyone at the table watches each dish move from sent to served." },
  { emoji: "🧾", title: "One person pays", text: "The bill adds itself up, ready to pay by UPI." },
];

export default function Home() {
  return (
    <main className="min-h-dvh bg-marigold">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 py-10 lg:min-h-dvh lg:grid-cols-2">
        <div>
          <p className="font-display text-2xl font-extrabold">Chatpat</p>
          <h1 className="mt-6 text-5xl font-extrabold sm:text-7xl">Scan the table. Order. Eat.</h1>
          <p className="mt-4 max-w-md text-xl">Your guests order from their own phones. You watch the whole floor come alive on one screen.</p>
          <Link href="/admin" className="mt-7 inline-flex min-h-14 items-center rounded-2xl bg-chilli px-7 font-display text-xl font-bold text-white shadow-[0_4px_0_var(--color-chilli-deep)] active:translate-y-[3px] active:shadow-none">Open your restaurant</Link>
        </div>
        <ul className="floor space-y-4 rounded-[36px] p-5 sm:p-10">
          {steps.map((s, i) => (
            <li key={s.title} className={`flex items-center gap-4 rounded-3xl bg-white p-5 ${i % 2 ? "sm:ml-10" : "sm:mr-10"}`}>
              <span className="text-5xl" aria-hidden>{s.emoji}</span>
              <div><h2 className="text-2xl font-bold">{s.title}</h2><p className="text-soft">{s.text}</p></div>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
