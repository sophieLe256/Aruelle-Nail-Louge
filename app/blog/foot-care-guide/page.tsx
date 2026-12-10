import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PageShell } from "@/components/page-shell";

const title = "A simple foot care routine between pedicures";
const description = "Easy habits for between visits, plus a quick guide to choosing a Classic, Deluxe, or Luxe pedicure at Aurelle.";

export const metadata: Metadata = { title, description };

export default function FootCareGuide() {
  return (
    <PageShell>
      <main>
        <section className="page-hero">
          <Link href="/blog" className="text-link blog-back">Back to the journal</Link>
          <p className="eyebrow">Between appointments</p>
          <h1>{title}</h1>
          <p>{description}</p>
        </section>

        <article className="blog-article">
          <Image className="blog-cover" src="/images/aurelle-spa-pedicure.webp" alt="Burgundy pedicure on a soft towel beside a bowl of flowers" width={1535} height={1024} sizes="(max-width: 760px) 90vw, 760px" />
          <p>Between appointments, a small routine is easier to keep up with than a big spa night. Start with a few habits after your shower, then decide what you want from your next pedicure: a quick refresh, a longer massage, or the full warm-towel treatment.</p>

          <h2>Keep the routine simple</h2>
          <ul>
            <li>After a shower, dry your feet well. If your heels feel dry, smooth a little foot lotion over the heels and soles.</li>
            <li>For a neat look between appointments, file rough nail edges gently instead of picking at them or peeling off polish.</li>
            <li>If you already have gel polish, tell us when you book. That gives us time to plan removal before applying your next color.</li>
          </ul>

          <h2>Pick the pedicure you’ll actually enjoy</h2>
          <dl className="blog-tiers">
            <div><dt>Essential · Classic</dt><dd>For regular upkeep: shaping, cuticle care, light exfoliation, a short massage, and regular polish.</dd></div>
            <div><dt>Botanical Spa · Deluxe</dt><dd>Choose this if you want an herbal soak, a smoothing treatment, and more time for massage.</dd></div>
            <div><dt>Luxe Ritual</dt><dd>Book this when you want to slow down with a conditioning mask, warm towels, and massage.</dd></div>
          </dl>

          <h2>One last thing before you book</h2>
          <p>Use your booking notes to tell us about existing gel, the finish you want, or how much time you have. If you’re deciding between two services, start with the one that gives you the step you care most about.</p>

          <div className="menu-booking-callout">
            <Link href="/services#pedicures" className="button">Compare pedicures</Link>
            <Link href="/booking" className="text-link">Request a visit</Link>
          </div>
        </article>
      </main>
    </PageShell>
  );
}
