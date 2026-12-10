import Image from "next/image";
import Link from "next/link";
import { PageShell } from "@/components/page-shell";
import { services } from "@/lib/site-data";

const categories = [
  {
    id: "manicures",
    title: "Manicures",
    intro: "Care for natural nails, from classic polish to glossy gel and structured overlays.",
    image: "/images/aurelle-pearl-french.webp",
    alt: "Soft pink French manicure with fine white tips and pearl accents",
  },
  {
    id: "pedicures",
    title: "Pedicures",
    intro: "Choose an everyday refresh, a longer herbal treatment, or a warm-towel ritual.",
    image: "/images/aurelle-spa-pedicure.webp",
    alt: "Burgundy pedicure on a soft towel beside a floral foot soak",
  },
  {
    id: "enhancements",
    title: "Enhancements",
    intro: "Add length, structure, or color with acrylic, soft-gel extensions, or dip powder.",
    image: "/images/aurelle-burgundy-set.webp",
    alt: "Deep burgundy almond-shaped nails with a thin gold accent",
  },
  {
    id: "waxing",
    title: "Waxing",
    intro: "Request an eyebrow, upper lip, or chin wax. Times are estimates; the salon will confirm pricing and staff availability before your visit.",
    image: null,
    alt: "",
  },
] as const;

const finishingTouches = [
  { title: "French finish", price: "$10", description: "Clean contrast tips in classic white or a shade you choose." },
  { title: "Custom nail art", price: "$8+", description: "Bring a reference for accents or hand-painted details. Pricing varies with the design." },
  { title: "Gel removal", price: "$12", description: "Removal of existing gel polish before your next service. Mention it when booking so we can allow time." },
  { title: "Chrome finish", price: "$15", description: "Fine powder buffed over color for a reflective or pearlescent finish." },
];

export default function Services() {
  return (
    <PageShell>
      <main>
        <section className="page-hero">
          <p className="eyebrow">Our services</p>
          <h1>The menu</h1>
          <p>Find what’s included, compare pedicure tiers, and choose the right finish. Prices may vary by length, shape, design, and product removal.</p>
        </section>

        <div className="service-list illustrated-menu">
          <nav className="menu-jumps" aria-label="Jump to a service category">
            {categories.map(({ id, title }) => <a key={id} href={`#${id}`}>{title}</a>)}
            <a href="#finishing-touches">Finishing touches</a>
          </nav>

          {categories.map(({ id, title, intro, image, alt }) => (
            <section className="illustrated-menu-group" id={id} key={id} aria-labelledby={`${id}-title`}>
              <div className="menu-category">
                {image && (
                  <div className="menu-category-image">
                    <Image src={image} alt={alt} fill sizes="(max-width: 760px) 90vw, 36vw" />
                  </div>
                )}
                <h2 id={`${id}-title`}>{title}</h2>
                <p>{intro}</p>
              </div>

              <div className="menu-items">
                {services.filter((service) => service.group === title).map((service) => (
                  <article className="service-item" key={service.title}>
                    <div>
                      {"tier" in service && <span className="menu-tier">{service.tier}</span>}
                      <h3>{service.title}</h3>
                      <p><strong>Includes:</strong> {service.includes}</p>
                      <p><strong>Best for:</strong> {service.bestFor}</p>
                    </div>
                    <div className="service-meta"><b>{service.price}</b><small>{service.time}</small></div>
                  </article>
                ))}
              </div>
            </section>
          ))}

          <section className="illustrated-menu-group" id="finishing-touches" aria-labelledby="finishing-touches-title">
            <div className="menu-category">
              <h2 id="finishing-touches-title">Finishing touches</h2>
              <p>Customize your service or make time for removal before a fresh set.</p>
            </div>
            <div className="menu-items">
              {finishingTouches.map(({ title, price, description }) => (
                <article className="service-item" key={title}>
                  <div><h3>{title}</h3><p>{description}</p></div>
                  <div className="service-meta"><b>{price}</b></div>
                </article>
              ))}
            </div>
          </section>

          <div className="menu-booking-callout">
            <p>Want more ideas before you decide?</p>
            <Link className="button" href="/booking">Book a service</Link>
            <Link className="text-link" href="/gallery">See the gallery</Link>
            <Link className="text-link" href="/blog/foot-care-guide">Read the foot care guide</Link>
          </div>
        </div>
      </main>
    </PageShell>
  );
}
