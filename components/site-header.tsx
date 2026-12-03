"use client";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useState } from "react";
import { nav } from "@/lib/site-data";
export function SiteHeader() {
  const [open, setOpen] = useState(false);
  return <header className="site-header"><Link href="/" className="brand" aria-label="Aurelle Nail Lounge home"><img src="/images/aurelle-mark.png" alt=""/><b>Aurelle</b><small>NAIL LOUNGE</small></Link><nav className={open ? "nav open" : "nav"} aria-label="Main navigation">{nav.map(([label, href]) => <Link key={href} href={href} onClick={() => setOpen(false)}>{label}</Link>)}<Link href="/booking" className="button button-small">Book now</Link></nav><button className="menu" aria-label="Toggle menu" onClick={() => setOpen(!open)}>{open ? <X/> : <Menu/>}</button></header>;
}
