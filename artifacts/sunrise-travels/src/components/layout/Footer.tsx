
import { useState } from "react";
import { Link } from "wouter";
import { Phone, Mail, MapPin, Clock, Star } from "lucide-react";
import { PHONE, PHONE_INTL, EMAIL, WHATSAPP_NUMBER, GOOGLE_REVIEWS_URL } from "@/lib/site-config";
import { getNextHajj } from "@/lib/hijri";

const headingClass =
  "mb-5 border-b border-white/10 pb-3 font-heading text-lg font-semibold leading-none text-white";

export default function Footer() {
  const hajjYear = getNextHajj().gregorianYear;
  const [newsletterEmail, setNewsletterEmail] = useState("");

  function handleNewsletterSubmit(event: React.FormEvent) {
    event.preventDefault();
    const email = newsletterEmail.trim();
    if (!email) return;
    const message = `Hello Sunrise Travels, please add me to your newsletter: ${email}`;
    window.location.assign(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`);
  }

  return (
    <footer className="mt-auto bg-[#071B17] pb-[calc(9rem+env(safe-area-inset-bottom))] pt-12 text-emerald-50/70 md:py-16">
      <div className="container mx-auto px-4">
        <div className="grid grid-cols-1 gap-y-10 sm:grid-cols-2 sm:gap-x-10 lg:grid-cols-[0.8fr_1fr_1.15fr_1.2fr] lg:gap-x-12">

          {/* Quick Links */}
          <div>
            <h4 className={headingClass}>Quick Links</h4>
            <nav className="grid grid-cols-2 gap-x-6 gap-y-3.5 text-sm sm:grid-cols-1">
              <Link href="/" className="transition-colors hover:text-amber-300">Home</Link>
              <Link href="/flights" className="transition-colors hover:text-amber-300">Flights</Link>
              <Link href="/umrah" className="transition-colors hover:text-amber-300">Umrah</Link>
              <Link href="/hajj" className="transition-colors hover:text-amber-300">Hajj {hajjYear}</Link>
              <Link href="/contact" className="transition-colors hover:text-amber-300">Contact Us</Link>
            </nav>
          </div>

          {/* Opening Hours */}
          <div>
            <h4 className={headingClass}>Opening Hours</h4>
            <ul className="space-y-3.5 text-sm">
              {[
                ["Mon – Fri", "10:00 – 18:00"],
                ["Saturday", "10:00 – 14:00"],
                ["Sunday", "Closed"],
              ].map(([day, hours]) => (
                <li key={day} className="flex items-start gap-3">
                  <Clock className="h-[18px] w-[18px] shrink-0 text-accent" />
                  <span className="flex flex-1 justify-between gap-4">
                    <span>{day}</span>
                    <span className="tabular-nums text-emerald-50/90">{hours}</span>
                  </span>
                </li>
              ))}
            </ul>
            <a
              href={GOOGLE_REVIEWS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-amber-300/30 bg-amber-300/10 px-3.5 py-2 text-sm font-semibold text-amber-200 transition-colors hover:bg-amber-300/20"
            >
              <Star className="h-4 w-4 fill-current" />
              Leave a Google review
            </a>
          </div>

          {/* Contact */}
          <div>
            <h4 className={headingClass}>Contact Us</h4>
            <ul className="space-y-3.5 text-sm">
              <li>
                <a href={`tel:${PHONE_INTL}`} className="flex items-start gap-3 transition-colors hover:text-amber-300">
                  <Phone className="h-[18px] w-[18px] shrink-0 text-accent" />
                  <span>{PHONE}</span>
                </a>
              </li>
              <li>
                <a href={`mailto:${EMAIL}`} className="flex items-start gap-3 transition-colors hover:text-amber-300">
                  <Mail className="h-[18px] w-[18px] shrink-0 text-accent" />
                  <span className="break-all">{EMAIL}</span>
                </a>
              </li>
              <li className="flex items-start gap-3">
                <MapPin className="h-[18px] w-[18px] shrink-0 text-accent" />
                <span>211A Dunstable Road,<br />Luton, LU1 1DD<br />United Kingdom</span>
              </li>
            </ul>
          </div>

          {/* Newsletter */}
          <div>
            <h4 className={headingClass}>Newsletter</h4>
            <p className="text-sm leading-relaxed">Subscribe for the latest travel deals, Hajj/Umrah updates, and news.</p>
            <form className="mt-4 flex flex-col gap-2" onSubmit={handleNewsletterSubmit}>
              <input
                type="email"
                placeholder="Email address"
                aria-label="Email address"
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                className="rounded-md border border-white/15 bg-white/5 px-4 py-2.5 text-sm text-white placeholder:text-emerald-50/40 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
                required
              />
              <button
                type="submit"
                className="rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-accent/85"
              >
                Subscribe
              </button>
              <p className="text-xs text-emerald-50/40">Opens WhatsApp to confirm your subscription.</p>
            </form>
          </div>
        </div>

        {/* Copyright */}
        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-8 text-center text-sm text-emerald-50/40 md:flex-row md:text-left">
          <p>© {new Date().getFullYear()} Sunrise Travels Centre Ltd. All rights reserved.</p>
          <div className="flex gap-4">
            <Link href="/privacy" className="transition-colors hover:text-amber-300">Privacy Policy</Link>
            <Link href="/terms" className="transition-colors hover:text-amber-300">Terms &amp; Conditions</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
