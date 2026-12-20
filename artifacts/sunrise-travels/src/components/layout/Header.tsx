
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Phone, MessageCircle, MapPin, Mail } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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

  const tabsRef = useRef<HTMLElement>(null);
  const [hideOffset, setHideOffset] = useState(0);

  // Measure how far the header must slide up so only the tab row stays visible (mobile/tablet only)
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const measure = () => setHideOffset(desktop.matches ? 0 : tabsRef.current?.offsetTop ?? 0);
    measure();
    const ro = new ResizeObserver(measure);
    if (tabsRef.current?.parentElement) ro.observe(tabsRef.current.parentElement);
    desktop.addEventListener("change", measure);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      desktop.removeEventListener("change", measure);
      window.removeEventListener("resize", measure);
    };
  }, []);

  // Hide on scroll down, show on scroll up. Uses a transform (not height changes),
  // so the page never jumps and the scroll position can't feed back into a shake loop.
  useEffect(() => {
    let lastY = Math.max(0, window.scrollY);
    let ticking = false;
    const update = () => {
      ticking = false;
      const maxY = document.documentElement.scrollHeight - window.innerHeight;
      const y = Math.min(Math.max(0, window.scrollY), Math.max(0, maxY)); // ignore iOS bounce
      setIsScrolled(y > 20);
      if (y <= 80) {
        setIsTopRowHidden(false);
        lastY = y;
        return;
      }
      const delta = y - lastY;
      if (Math.abs(delta) < 10) return;
      setIsTopRowHidden(delta > 0);
      lastY = y;
    };
    const handleScroll = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const slideUp = isTopRowHidden && hideOffset > 0;

  return (
    <header
      data-site-header
      data-hide-offset={hideOffset}
      data-top-hidden={slideUp ? "true" : "false"}
      style={{ transform: slideUp ? `translateY(-${hideOffset}px)` : "translateY(0)" }}
      className={`sticky top-0 z-50 w-full will-change-transform transition-[transform,background-color,box-shadow] duration-300 ease-out ${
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

      {/* Main Nav — on mobile the whole header slides up when scrolling down, leaving only the tab row */}
      <div className="container mx-auto flex items-center justify-between gap-3 px-4 py-3 lg:py-4">
        <Link href="/" aria-label="Go to home page" className="flex shrink-0 items-center">
          <img
            src="/logo.png"
            alt="Sunrise Travels"
            className="h-14 w-auto object-contain sm:h-[4.5rem] lg:h-24"
          />
        </Link>

        {/* Desktop Navigation */}
        <nav className="hidden items-center gap-1 rounded-full border border-emerald-900/15 bg-emerald-100/90 p-1.5 shadow-inner lg:flex xl:p-2 2xl:gap-1.5">
          {navLinks.map((link) => {
            const active = isActive(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`relative whitespace-nowrap rounded-full px-3.5 py-2.5 text-[0.8rem] font-extrabold uppercase tracking-[0.1em] xl:px-4 xl:py-3 xl:text-[0.86rem] 2xl:px-5 2xl:text-[0.9rem] xl:tracking-[0.12em] transition-all duration-200 ${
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
                {active && <span className="absolute -bottom-0.5 left-1/2 h-1 w-7 -translate-x-1/2 rounded-full bg-amber-400" />}
              </Link>
            );
          })}
        </nav>

        {/* Desktop CTAs */}
        <div className="hidden items-center gap-2.5 lg:flex 2xl:gap-3">
          <Button asChild variant="outline" className="hidden h-12 rounded-full border-primary/25 px-5 text-[0.95rem] font-bold text-primary hover:bg-primary/5 xl:inline-flex">
            <a href={`tel:${PHONE_INTL}`}>
              <Phone className="mr-2 h-5 w-5" />
              {PHONE}
            </a>
          </Button>
          <Button asChild className="h-11 rounded-full bg-[#25D366] px-5 text-[0.95rem] font-bold text-white shadow-md hover:bg-[#20bd5a] xl:h-12">
            <a href={`https://wa.me/${WHATSAPP_NUMBER}`} target="_blank" rel="noopener noreferrer">
              <MessageCircle className="mr-2 h-5 w-5" />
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
      <nav ref={tabsRef} className="border-t border-emerald-900/15 bg-emerald-100/90 lg:hidden">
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
