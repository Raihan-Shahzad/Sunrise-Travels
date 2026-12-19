import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Phone, MessageCircle, MapPin, Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { PHONE, PHONE_INTL, WHATSAPP_NUMBER, EMAIL } from "@/lib/site-config";
import { getNextHajj } from "@/lib/hijri";

export default function Header() {
  const [isScrolled, setIsScrolled] = useState(false);
  const hajjYear = getNextHajj().gregorianYear;
  const [location] = useLocation();
  const navLinks = [
    { href: "/", label: "Home" },
    { href: "/flights", label: "Flights" },
    { href: "/umrah", label: "Umrah" },
    { href: "/hajj", label: `Hajj ${hajjYear}` },
    { href: "/contact", label: "Contact Us" },
  ];
  const isActive = (href: string) => (href === "/" ? location === "/" : location.startsWith(href));

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener("scroll", handleScroll);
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

      {/* Main Nav */}
      <div className="container mx-auto flex items-center justify-between gap-3 px-4 py-2.5 lg:p-4">
        <Link href="/" aria-label="Sunrise Travels home" className="group flex min-w-0 shrink-0 items-center gap-2 sm:gap-3">
          {/* Logo emblem, cropped from /logo.png's transparent padding */}
          <span className="relative block h-9 w-[70px] shrink-0 overflow-hidden transition-transform duration-300 group-hover:scale-105 sm:h-11 sm:w-[86px] xl:h-12 xl:w-[94px]">
            <img
              src="/logo.png"
              alt=""
              className="absolute max-w-none"
              style={{ width: "133.45%", height: "175.04%", left: "-15.9%", top: "-36.24%" }}
            />
          </span>
          <span className="flex flex-col items-start leading-none">
            <span
              className="font-heading text-[1.4rem] font-bold tracking-[-0.01em] text-transparent bg-clip-text bg-gradient-to-b from-amber-400 via-amber-500 to-orange-600 sm:text-[1.7rem] xl:text-[1.9rem]"
              style={{ paddingRight: "0.05em", fontVariationSettings: '"opsz" 144' }}
            >
              Sunrise
            </span>
            <span className="mt-0.5 flex items-center gap-1.5 text-[0.6rem] font-bold uppercase tracking-[0.36em] text-[#0D2B1D] sm:text-[0.7rem] sm:tracking-[0.42em] xl:text-[0.76rem]">
              <span className="h-[2px] w-2.5 rounded-full bg-amber-500 sm:w-3.5" aria-hidden="true" />
              Travels
            </span>
          </span>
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
            className="inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full border border-emerald-900/15 bg-white px-2.5 min-[400px]:px-3 text-xs font-bold uppercase tracking-wide text-[#0D2B1D] shadow-sm transition active:scale-95"
          >
            <Phone className="h-4 w-4" />
            <span className="hidden min-[400px]:inline">Call<span className="hidden sm:inline"> Us</span></span>
          </a>
          <a
            href={`https://wa.me/${WHATSAPP_NUMBER}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="WhatsApp us"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#25D366] px-3 text-xs font-bold uppercase tracking-wide text-white shadow-sm transition hover:bg-[#20bd5a] active:scale-95"
          >
            <MessageCircle className="h-4 w-4" />
            <span>WhatsApp</span>
          </a>
        </div>
      </div>

      {/* Mobile tab links */}
      <nav className="border-t border-emerald-900/15 bg-emerald-100/90 lg:hidden">
        <div className="container mx-auto flex gap-1 px-2 py-2 sm:justify-center sm:gap-1.5 sm:px-3">
          {navLinks.map((link) => {
            const active = isActive(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`flex-1 whitespace-nowrap rounded-full px-1 py-2 text-center text-[0.66rem] font-black uppercase leading-none tracking-normal transition active:scale-95 min-[400px]:text-[0.72rem] sm:flex-none sm:px-4 sm:text-[0.82rem] sm:tracking-[0.06em] ${
                  active
                    ? "bg-[#0D2B1D] text-white shadow-md shadow-emerald-900/20"
                    : "bg-white text-[#0D2B1D] shadow-sm ring-1 ring-emerald-900/10"
                }`}
              >
                {link.href === "/contact" ? (
                  <>
                    Contact<span className="hidden sm:inline"> Us</span>
                  </>
                ) : (
                  link.label
                )}
              </Link>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
