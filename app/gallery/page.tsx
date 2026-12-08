import Image from "next/image";
import Link from "next/link";
import { PageShell } from "@/components/page-shell";

const galleryImages = [
  {
    src: "/images/aurelle-burgundy-set.webp",
    alt: "Glossy burgundy almond manicure with a delicate gold accent",
    className: "gallery-card wide",
  },
  {
    src: "/images/aurelle-pearl-french.webp",
    alt: "Blush micro-French manicure with pearl details",
    className: "gallery-card",
  },
  {
    src: "/images/aurelle-color-story.webp",
    alt: "Aurelle-inspired burgundy, blush, nude, ivory and gold polish palette",
    className: "gallery-card",
  },
  {
    src: "/images/aurelle-gallery.png",
    alt: "Burgundy nail art with sculpted details",
    className: "gallery-card",
  },
  {
    src: "/images/aurelle-spa-pedicure.webp",
    alt: "Luxury berry pedicure ritual with orchids and warm spa details",
    className: "gallery-card wide",
  },
  {
    src: "/images/aurelle-hero.png",
    alt: "Neutral almond manicure styled with plum orchids and pearl accents",
    className: "gallery-card wide",
  },
] as const;

export default function Gallery() {
  return (
    <PageShell>
      <main>
        <section className="page-hero">
          <p className="eyebrow">The Aurelle edit</p>
          <h1>Made to be noticed.</h1>
          <p>Explore refined color, thoughtful details, and restorative rituals created for every version of you.</p>
        </section>

        <section className="gallery-grid" aria-label="Aurelle nail and spa gallery">
          <GalleryImage {...galleryImages[0]} priority />
          <div className="gallery-card quote">“The perfect set begins with your point of view.”</div>
          <GalleryImage {...galleryImages[1]} />
          <GalleryImage {...galleryImages[2]} />
          <GalleryImage {...galleryImages[3]} />
          <div className="gallery-card quote">Soft neutrals.<br />Bold details.<br />Always yours.</div>
          <GalleryImage {...galleryImages[4]} />
          <GalleryImage {...galleryImages[5]} />
          <div className="gallery-card quote cta">
            <div>
              <p className="eyebrow">Your next ritual</p>
              <Link className="button" href="/booking">Create your set</Link>
            </div>
          </div>
        </section>
      </main>
    </PageShell>
  );
}

function GalleryImage({
  src,
  alt,
  className,
  priority = false,
}: {
  src: string;
  alt: string;
  className: string;
  priority?: boolean;
}) {
  return (
    <div className={className}>
      <Image src={src} alt={alt} fill sizes="(max-width: 760px) 50vw, 38vw" priority={priority} />
    </div>
  );
}
