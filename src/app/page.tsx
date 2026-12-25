import { PublicTools } from "@/components/PublicTools";
import { StartButton } from "@/components/StartButton";

export default function Home() {
  return (
    <>
      <section className="py-12 sm:py-20">
        <h1 className="max-w-2xl text-4xl font-extrabold leading-[1.05] tracking-tight text-balance sm:text-6xl">
          Borrow what you need. Lend what you don&apos;t.
        </h1>
        <p className="mt-5 max-w-lg text-lg text-soft">
          LendLoop is a shared tool shed for your neighbourhood. Ask for the dates you want, and the owner says yes or no.
        </p>
        <div className="mt-8"><StartButton /></div>
      </section>
      <PublicTools />
    </>
  );
}
