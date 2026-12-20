
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Phone, MessageCircle, MapPin, Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { PHONE, PHONE_INTL, WHATSAPP_NUMBER, EMAIL } from "@/lib/site-config";
import { getNextHajj } from "@/lib/hijri";

export default function Header() {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isTopRowHidden, setIsTopRowHidden] = useState(false);
  const hajjYear = getNextHajj().gregorianYear;
  const [location] = useLocation();
  const navLinks = [
    { href: "/", label: "Home", shortLabel: "Home" },
    { href: "/flights", label: "Flights", shortLabel: "Flights" },
    { href: "/umrah", label: "Umrah", shortLabel: "Umrah" },
    { href: "/hajj", label: `Hajj ${hajjYear}`, shortLabel: "Hajj" },
    { href: "/contact", label: "Contact Us", shortLabel: "Contact" },
  ];
  const isActive = (href: string) => (href === "/" ? location === "/" : location.startsWith(href));

  useEffect(() => {
    let lastY = window.scrollY;
    const handleScroll = () => {
      const y = window.scrollY;
      setIsScrolled(y > 20);
      if (Math.abs(y - lastY) < 6) return;
      setIsTopRowHidden(y > lastY && y > 72);
      lastY = y;
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-50 w-full transition-all duration-300 ${
        isScrolled
          ? "border-b border-slate-200/70 bg-white/95 shadow-md backdrop-blur-sm"
          : "border-b border-slate-200/70 bg-white"
      }`}
    >
      {/* Top Info Bar */}
      <div className="hidden bg-[#071B17] py-2 text-[0.68rem] uppercase tracking-[0.16em] text-emerald-50/70 md:block">
        <div className="container mx-auto flex items-center justify-between px-4">
          <div className="flex gap-6">
            <a href={`tel:${PHONE_INTL}`} className="flex items-center gap-2 transition hover:text-amber-300">
              <Phone className="h-3 w-3" />
              {PHONE}
            </a>
            <a href={`mailto:${EMAIL}`} className="flex items-center gap-2 transition hover:text-amber-300">
              <Mail className="h-3 w-3" />
              {EMAIL}
            </a>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="h-3 w-3" />
            <span>211A Dunstable Road, Luton, LU1 1DD</span>
          </div>
        </div>
      </div>

      {/* Main Nav — logo + actions collapse on mobile when scrolling down */}
      <div
        className={`container mx-auto flex items-center justify-between gap-3 overflow-hidden px-4 transition-all duration-300 lg:py-4 ${
          isTopRowHidden
            ? "max-h-0 py-0 opacity-0 lg:max-h-none lg:py-4 lg:opacity-100"
            : "max-h-32 py-3 opacity-100"
        }`}
      >
        <Link href="/" aria-label="Go to home page" className="flex shrink-0 items-center">
          <img
            src="/logo.png"
            alt="Sunrise Travels"
            className="h-14 w-auto object-contain sm:h-[4.5rem] lg:h-24"
          />
        </Link>

        {/* Desktop Navigation */}
        <nav className="hidden items-center gap-1 rounded-full border border-emerald-900/15 bg-emerald-100/90 p-1.5 shadow-inner lg:flex">
          {navLinks.map((link) => {
            const active = isActive(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`relative whitespace-nowrap rounded-full px-3 py-2 text-[0.74rem] font-extrabold uppercase tracking-[0.1em] xl:px-4 xl:text-[0.8rem] xl:tracking-[0.12em] transition-all duration-200 ${
                  active
                    ? "bg-[#0D2B1D] text-white shadow-md shadow-emerald-900/20"
                    : "group hover:scale-110 hover:bg-white hover:shadow-sm"
                }`}
              >
                {active ? (
                  link.label
                ) : (
                  <span className="bg-[linear-gradient(to_right,#C08A00_0%,#047857_50%,#0D2B1D_50%,#0D2B1D_100%)] bg-[length:200%_100%] bg-[position:100%_0] bg-clip-text text-transparent transition-[background-position] duration-500 ease-out group-hover:bg-[position:0%_0]">
                    {link.label}
                  </span>
                )}
                {active && <span className="absolute -bottom-0.5 left-1/2 h-1 w-6 -translate-x-1/2 rounded-full bg-amber-400" />}
              </Link>
            );
          })}
        </nav>

        {/* Desktop CTAs */}
        <div className="hidden items-center gap-3 lg:flex">
          <Button asChild variant="outline" className="hidden xl:inline-flex border-primary/25 font-semibold text-primary hover:bg-primary/5">
            <a href={`tel:${PHONE_INTL}`}>
              <Phone className="mr-2 h-4 w-4" />
              {PHONE}
            </a>
          </Button>
          <Button asChild className="bg-[#25D366] font-semibold text-white shadow-sm hover:bg-[#20bd5a]">
            <a href={`https://wa.me/${WHATSAPP_NUMBER}`} target="_blank" rel="noopener noreferrer">
              <MessageCircle className="mr-2 h-4 w-4" />
              WhatsApp Us
            </a>
          </Button>
        </div>

        {/* Mobile actions */}
        <div className="flex items-center gap-2 lg:hidden">
          <a
            href={`tel:${PHONE_INTL}`}
            aria-label="Call us"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-emerald-900/15 bg-white text-[#0D2B1D] shadow-sm transition hover:bg-emerald-50 active:scale-95"
          >
            <Phone className="h-[18px] w-[18px]" />
          </a>
          <a
            href={`https://wa.me/${WHATSAPP_NUMBER}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="WhatsApp us"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#25D366] text-white shadow-sm transition hover:bg-[#20bd5a] active:scale-95"
          >
            <MessageCircle className="h-[18px] w-[18px]" />
          </a>
        </div>
      </div>

      {/* Mobile tab links — five equal columns, always fits the screen */}
      <nav className="border-t border-emerald-900/15 bg-emerald-100/90 lg:hidden">
        <div className="mx-auto w-full px-[2%] py-2">
          <div className="grid w-full grid-cols-5 gap-[1.5%]">
            {navLinks.map((link) => {
              const active = isActive(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex w-full items-center justify-center whitespace-nowrap rounded-full px-[2%] py-2.5 text-center text-[0.62rem] font-black uppercase leading-none tracking-[0.01em] transition active:scale-95 min-[380px]:text-[0.68rem] ${
                    active
                      ? "bg-[#0D2B1D] text-white shadow-md shadow-emerald-900/25"
                      : "bg-white/90 text-[#0D2B1D] ring-1 ring-emerald-900/10"
                  }`}
                >
                  {link.shortLabel}
                  {active && (
                    <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-amber-400" />
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      </nav>
    </header>
  );
}
