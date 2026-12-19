import { useState } from "react";
import { Link } from "wouter";
import { Phone, Mail, MapPin, Facebook, Instagram, Twitter, Clock, Star } from "lucide-react";
import { PHONE, PHONE_INTL, EMAIL, WHATSAPP_NUMBER, GOOGLE_REVIEWS_URL } from "@/lib/site-config";
import { getNextHajj } from "@/lib/hijri";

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
    <footer className="mt-auto bg-[#071B17] py-12 text-emerald-50/70 md:py-16">
      <div className="container mx-auto px-4">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 md:gap-x-10 lg:grid-cols-[1.1fr_1.1fr_0.95fr_1.2fr] lg:gap-x-12">
          {/* Brand */}
          <div className="col-span-2 space-y-5 md:col-span-1">
            <Link href="/" aria-label="Sunrise Travels home" className="inline-flex flex-col items-start leading-none">
              <span className="font-heading text-2xl font-bold text-transparent bg-clip-text bg-gradient-to-b from-amber-200 via-amber-300 to-orange-400" style={{ fontVariationSettings: '"opsz" 144' }}>
                Sunrise
              </span>
              <span className="mt-1 flex items-center gap-1.5 text-[0.7rem] font-bold uppercase tracking-[0.42em] text-white">
                <span className="h-[2px] w-3.5 rounded-full bg-amber-400" aria-hidden="true" />
                Travels
              </span>
            </Link>
            <p className="max-w-xs text-sm leading-relaxed text-emerald-50/60">
              Your trusted partner for worldwide flights and Hajj and Umrah packages, from our office in Luton.
            </p>
            <div className="flex gap-3 pt-1">
              <a href="#" className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/5 transition-colors hover:bg-accent hover:text-primary" aria-label="Facebook">
                <Facebook className="h-4 w-4" />
              </a>
              <a href="#" className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/5 transition-colors hover:bg-accent hover:text-primary" aria-label="Instagram">
                <Instagram className="h-4 w-4" />
              </a>
              <a href="#" className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/5 transition-colors hover:bg-accent hover:text-primary" aria-label="Twitter">
                <Twitter className="h-4 w-4" />
              </a>
            </div>
          </div>

          {/* Contact & Hours */}
          <div className="col-span-2 space-y-5 md:col-span-1">
            <h4 className="font-heading text-lg font-semibold text-white">Contact Us</h4>
            <div className="space-y-4 text-sm">
              <a href={`tel:${PHONE_INTL}`} className="flex items-start gap-3 transition hover:text-amber-300">
                <Phone className="h-5 w-5 shrink-0 text-accent" />
                <span className="mt-0.5">{PHONE}</span>
              </a>
              <a href={`mailto:${EMAIL}`} className="flex items-start gap-3 transition hover:text-amber-300">
                <Mail className="h-5 w-5 shrink-0 text-accent" />
                <span className="mt-0.5">{EMAIL}</span>
              </a>
              <div className="flex items-start gap-3">
                <MapPin className="h-5 w-5 shrink-0 text-accent" />
                <span className="mt-0.5">211A Dunstable Road,<br />Luton, LU1 1DD<br />United Kingdom</span>
              </div>
              <div className="flex items-start gap-3 pt-2">
                <Clock className="h-5 w-5 shrink-0 text-accent" />
                <span className="mt-0.5 text-emerald-50/50">
                  Mon-Fri: 10:00 - 18:00<br />
                  Sat: 10:00 - 14:00<br />
                  Sun: Closed
                </span>
              </div>
            </div>
          </div>

          {/* Quick Links */}
          <div className="col-span-2 space-y-5 sm:col-span-1">
            <h4 className="font-heading text-lg font-semibold text-white">Quick Links</h4>
            <nav className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-1">
              <Link href="/" className="transition-colors hover:text-amber-300">Home</Link>
              <Link href="/flights" className="transition-colors hover:text-amber-300">Flights</Link>
              <Link href="/umrah" className="transition-colors hover:text-amber-300">Umrah</Link>
              <Link href="/hajj" className="transition-colors hover:text-amber-300">Hajj {hajjYear}</Link>
              <Link href="/contact" className="transition-colors hover:text-amber-300">Contact Us</Link>
            </nav>
            <a
              href={GOOGLE_REVIEWS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-amber-300/30 bg-amber-300/10 px-4 py-2.5 text-sm font-semibold text-amber-200 transition-colors hover:bg-amber-300/20"
            >
              <Star className="h-4 w-4 fill-current" />
              Leave a Google review
            </a>
          </div>

          {/* Newsletter */}
          <div className="col-span-2 space-y-5 sm:col-span-1">
            <h4 className="font-heading text-lg font-semibold text-white">Newsletter</h4>
            <p className="text-sm text-emerald-50/60">Subscribe for the latest travel deals, Hajj/Umrah updates, and news.</p>
            <form className="flex flex-col gap-2" onSubmit={handleNewsletterSubmit}>
              <input
                type="email"
                placeholder="Email address"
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

        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-8 text-sm text-emerald-50/40 md:flex-row">
          <p>© {new Date().getFullYear()} Sunrise Travels. All rights reserved.</p>
          <div className="flex gap-4">
            <a href="#" className="transition-colors hover:text-amber-300">Privacy Policy</a>
            <a href="#" className="transition-colors hover:text-amber-300">Terms of Service</a>
          </div>
        </div>
      </div>
    </footer>
  );
}
