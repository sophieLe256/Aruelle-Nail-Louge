import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PageShell } from "@/components/page-shell";

export const metadata: Metadata = {
  title: "Blog",
  description: "Nail care notes and tips for planning your next visit to Aurelle Nail Lounge.",
};

export default function Blog() {
  return (
    <PageShell>
      <main>
        <section className="page-hero">
          <p className="eyebrow">The Aurelle journal</p>
          <h1>Notes from the nail lounge</h1>
          <p>Simple ways to care for your nails, choose a service, and make the most of your next visit.</p>
        </section>
        <section className="blog-list" aria-label="Articles">
          <article className="blog-card">
            <Image src="/images/aurelle-spa-pedicure.webp" alt="Burgundy pedicure beside a floral foot soak" width={1535} height={1024} sizes="(max-width: 760px) 90vw, 40vw" />
            <div>
              <p className="eyebrow">Pedicure guide</p>
              <h2><Link href="/blog/foot-care-guide">A simple foot care routine between pedicures</Link></h2>
              <p>What to do between visits, what to mention before you book, and how our Classic, Deluxe, and Luxe pedicures differ.</p>
              <Link className="text-link" href="/blog/foot-care-guide">Read the foot care guide</Link>
            </div>
          </article>
        </section>
      </main>
    </PageShell>
  );
}
