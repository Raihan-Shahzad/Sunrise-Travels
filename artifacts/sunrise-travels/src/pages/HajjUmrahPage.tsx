import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Check, Phone, MessageCircle, Star, Shield, Heart, Clock, Plane, Bus, FileText, MapPin, Users, ChevronRight, CalendarDays } from "lucide-react";
import { PHONE_INTL, WHATSAPP_NUMBER } from "@/lib/site-config";
import { Link } from "wouter";
import { getCurrentHijri } from "@/lib/hijri";

const ASSET_BASE = import.meta.env.BASE_URL;

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

type UmrahPackage = {
  id: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  price_from: number;
  duration_days: number | null;
  departure_date: string | null;
  return_date: string | null;
  makkah_hotel: string | null;
  madinah_hotel: string | null;
  makkah_hotel_stars: number | null;
  madinah_hotel_stars: number | null;
  inclusions: string[] | null;
  image_urls: string[] | null;
  featured: boolean;
};

const PACKAGE_COLUMNS = "id,title,subtitle,description,price_from,duration_days,departure_date,return_date,makkah_hotel,madinah_hotel,makkah_hotel_stars,madinah_hotel_stars,inclusions,image_urls,featured";

function formatDate(value: string | null) {
  if (!value) return "";
  const d = new Date(`${value}T00:00:00`);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function HotelStars({ count }: { count: number | null }) {
  if (!count) return null;
  return (
    <span className="inline-flex gap-0.5 text-amber-400" aria-label={`${count}-star hotel`}>
      {Array.from({ length: count }, (_, i) => <Star key={i} className="w-3 h-3 fill-current" />)}
    </span>
  );
}

function usePublishedPackages() {
  const [packages, setPackages] = useState<UmrahPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!SUPABASE_URL || !SUPABASE_KEY) { setFailed(true); setLoading(false); return; }
      try {
        const res = await fetch(
          `${SUPABASE_URL}/rest/v1/umrah_packages?select=${PACKAGE_COLUMNS}&status=eq.published&order=featured.desc,created_at.desc`,
          { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } },
        );
        if (!res.ok) throw new Error(String(res.status));
        const rows = (await res.json()) as UmrahPackage[];
        if (!cancelled) setPackages(rows);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  return { packages, loading, failed };
}

const included = [
  { icon: Plane, label: "Return Flights", sub: "From UK airports" },
  { icon: FileText, label: "Umrah Visa", sub: "Fast processing" },
  { icon: Bus, label: "All Transfers", sub: "Airport & intercity" },
  { icon: MapPin, label: "Ziyarah Tour", sub: "Holy sites visits" },
  { icon: Users, label: "Group Leader", sub: "Experienced scholar" },
  { icon: Clock, label: "24/7 Support", sub: "Always available" },
];

const whyUs = [
  { icon: Heart, title: "Scholar-Led Groups", desc: "Our groups are led by experienced scholars who guide you spiritually throughout." },
  { icon: Shield, title: "Over 20 Years Experience", desc: "We have been organising pilgrimages for over two decades from the UK." },
  { icon: Star, title: "5-Star Reviews", desc: "Hundreds of satisfied pilgrims return to us year after year." },
];

const sites: { name: string; location: string; image: string; position?: string }[] = [
  { name: "Masjid al-Haram", location: "Makkah", image: `${ASSET_BASE}images/makkah-kaaba.jpg` },
  { name: "Masjid Nabawi", location: "Madinah", image: `${ASSET_BASE}images/madinah-masjid-nabawi.jpg` },
  { name: "Masjid Quba", location: "Madinah", image: `${ASSET_BASE}images/masjid-quba.jpg`, position: "center 75%" },
];

const current = getCurrentHijri();

export default function UmrahPage() {
  const { packages, loading, failed } = usePublishedPackages();

  return (
    <div className="bg-slate-50 min-h-screen">

      {/* ── Hero ── */}
      <section className="relative min-h-[560px] flex items-center overflow-hidden">
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url('${ASSET_BASE}images/makkah-kaaba.jpg')` }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0D2B1D]/90 via-[#0D2B1D]/75 to-[#0D2B1D]/90" />

        {/* Islamic geometric overlay */}
        <div
          className="absolute inset-0 opacity-10"
          style={{
            backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23D4AF37' fill-opacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`,
          }}
        />

        <div className="container mx-auto px-4 relative z-10 text-center max-w-3xl py-24">
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }}>
            <p className="text-amber-400 font-semibold tracking-[0.3em] uppercase text-sm mb-3">بسم الله الرحمن الرحيم</p>
            <h1 className="font-heading text-4xl md:text-6xl font-semibold tracking-tight text-white leading-[1.05] mb-5">
              Plan Your Umrah Journey<br />
              <span className="text-amber-400">with Confidence</span>
            </h1>
            <p className="text-lg text-emerald-100 mb-8 max-w-2xl mx-auto leading-relaxed">
              Alhamdulillah — let us handle every detail of your pilgrimage so you can focus entirely on your worship. Trusted by thousands of UK Muslims since 2003.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <a
                href="#packages"
                className="bg-amber-500 hover:bg-amber-400 text-[#0D2B1D] font-bold px-8 py-4 rounded-xl transition-all shadow-lg text-base flex items-center justify-center gap-2"
              >
                View Packages <ChevronRight className="w-5 h-5" />
              </a>
              <a
                href={`https://wa.me/${WHATSAPP_NUMBER}`}
                target="_blank" rel="noopener noreferrer"
                className="bg-white/10 hover:bg-white/20 border border-white/30 text-white font-semibold px-8 py-4 rounded-xl transition-all backdrop-blur-sm text-base flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-5 h-5 text-[#25D366]" /> WhatsApp Us
              </a>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── Trust strip ── */}
      <div className="bg-[#0D2B1D] border-b border-emerald-900">
        <div className="container mx-auto px-4 py-4">
          <div className="flex flex-wrap justify-center gap-x-10 gap-y-2 text-sm text-emerald-200">
            {["20+ Years Experience", "Scholar-Led Groups"].map((t) => (
              <span key={t} className="flex items-center gap-2">
                <span className="text-amber-400">✦</span> {t}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* ── Main content ── */}
      <section className="py-16 container mx-auto px-4">
        <div className="max-w-5xl mx-auto space-y-16">

            {/* Why choose us */}
            <div>
              <span className="text-emerald-700 font-semibold tracking-wider uppercase text-xs mb-2 block">Why Sunrise Travels</span>
              <h2 className="font-heading text-3xl font-bold mb-8 text-slate-900">Pilgrimage with Peace of Mind</h2>
              <div className="grid sm:grid-cols-2 gap-5">
                {whyUs.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex gap-4">
                      <div className="w-11 h-11 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-700 shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900 mb-1">{item.title}</h3>
                        <p className="text-slate-500 text-sm leading-relaxed">{item.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Packages */}
            <div id="packages">
              <span className="text-emerald-700 font-semibold tracking-wider uppercase text-xs mb-2 block">{current.gregorianYear} / {current.hijriYear}H Packages</span>
              <h2 className="font-heading text-3xl font-bold mb-8 text-slate-900">Choose Your Package</h2>
              {loading ? (
                <div className="space-y-6">
                  {[0, 1].map((i) => (
                    <div key={i} className="bg-white rounded-2xl border-2 border-slate-200 overflow-hidden animate-pulse">
                      <div className="flex flex-col md:flex-row">
                        <div className="md:w-72 h-48 md:h-auto bg-slate-200" />
                        <div className="flex-1 p-6 space-y-3">
                          <div className="h-5 w-1/2 bg-slate-200 rounded" />
                          <div className="h-4 w-1/3 bg-slate-100 rounded" />
                          <div className="h-16 bg-slate-100 rounded-xl" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : packages.length === 0 ? (
                <div className="bg-white rounded-2xl border-2 border-dashed border-slate-200 p-10 text-center">
                  <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-700 mx-auto mb-4">
                    <Star className="w-6 h-6" />
                  </div>
                  <h3 className="font-heading text-xl font-bold text-slate-900">
                    {failed ? "Packages are unavailable right now" : "New packages coming soon"}
                  </h3>
                  <p className="text-slate-500 text-sm mt-2 max-w-md mx-auto">
                    Call or message us for current Umrah dates and prices — we'll put together a free, no-obligation quote.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-3 justify-center mt-6">
                    <a href={`tel:${PHONE_INTL}`} className="flex items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors">
                      <Phone className="w-4 h-4" /> Call Us
                    </a>
                    <a href={`https://wa.me/${WHATSAPP_NUMBER}`} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#1fbd5a] text-white px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors">
                      <MessageCircle className="w-4 h-4" /> WhatsApp
                    </a>
                  </div>
                </div>
              ) : (
              <div className="space-y-6">
                {packages.map((pkg, i) => {
                  const image = pkg.image_urls?.[0];
                  const dates = [formatDate(pkg.departure_date), formatDate(pkg.return_date)].filter(Boolean).join(" – ");
                  const inclusions = pkg.inclusions ?? [];
                  return (
                  <motion.div
                    key={pkg.id}
                    initial={{ opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: Math.min(i, 4) * 0.1 }}
                    className={`bg-white rounded-2xl border-2 ${pkg.featured ? "border-amber-400" : "border-slate-200"} shadow-sm overflow-hidden`}
                  >
                    {pkg.subtitle && (
                      <div className="bg-amber-500 text-[#0D2B1D] text-xs font-bold uppercase tracking-wider px-4 py-1.5 text-center">
                        ✦ {pkg.subtitle}
                      </div>
                    )}
                    <div className="flex flex-col md:flex-row">
                      <div className="relative md:w-72 shrink-0 aspect-[16/9] md:aspect-auto bg-gradient-to-br from-emerald-900 to-[#0D2B1D]">
                        {image ? (
                          <img src={image} alt={pkg.title} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                        ) : (
                          <div
                            className="absolute inset-0 bg-cover bg-center opacity-60"
                            style={{ backgroundImage: `url('${ASSET_BASE}images/makkah-kaaba.jpg')` }}
                          />
                        )}
                      </div>
                    <div className="p-6 flex flex-col lg:flex-row gap-6 flex-1 min-w-0">
                      <div className="flex-1 space-y-4 min-w-0">
                        <div className="flex justify-between items-start gap-4">
                          <div className="min-w-0">
                            <h3 className="font-heading text-xl font-bold text-slate-900">{pkg.title}</h3>
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 mt-1.5">
                              {pkg.duration_days ? <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" />{pkg.duration_days} days</span> : null}
                              {dates && <span className="flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5" />{dates}</span>}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-xs text-slate-400">Starting from</span>
                            <div className="font-bold text-2xl text-emerald-700">£{Number(pkg.price_from).toLocaleString("en-GB")}</div>
                            <span className="text-xs text-slate-400">per person</span>
                          </div>
                        </div>

                        {(pkg.makkah_hotel || pkg.madinah_hotel) && (
                          <div className="bg-slate-50 rounded-xl p-4 space-y-2 text-sm">
                            {pkg.makkah_hotel && (
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-700">
                                <span className="text-amber-500 shrink-0">🕋</span>
                                <span><strong>Makkah:</strong> {pkg.makkah_hotel}</span>
                                <HotelStars count={pkg.makkah_hotel_stars} />
                              </div>
                            )}
                            {pkg.madinah_hotel && (
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-700">
                                <span className="text-emerald-600 shrink-0">🕌</span>
                                <span><strong>Madinah:</strong> {pkg.madinah_hotel}</span>
                                <HotelStars count={pkg.madinah_hotel_stars} />
                              </div>
                            )}
                          </div>
                        )}

                        {pkg.description && (
                          <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">{pkg.description}</p>
                        )}

                        {inclusions.length > 0 && (
                          <div className="grid sm:grid-cols-2 gap-y-1.5 gap-x-4">
                            {inclusions.map((f, idx) => (
                              <div key={idx} className="flex items-center gap-2 text-sm text-slate-600">
                                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>{f}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col gap-3 justify-center lg:border-l lg:border-slate-100 lg:pl-6 lg:w-44 shrink-0">
                        <a href={`tel:${PHONE_INTL}`} className="flex items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white py-2.5 rounded-xl text-sm font-semibold transition-colors">
                          <Phone className="w-4 h-4" /> Call to Book
                        </a>
                        <a href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(`Assalamu alaikum, I'm interested in the "${pkg.title}" Umrah package.`)}`} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#1fbd5a] text-white py-2.5 rounded-xl text-sm font-semibold transition-colors">
                          <MessageCircle className="w-4 h-4" /> WhatsApp
                        </a>
                        <p className="text-center text-xs text-slate-400">Free quote · No commitment</p>
                      </div>
                    </div>
                    </div>
                  </motion.div>
                  );
                })}
              </div>
              )}
            </div>

            {/* What's included */}
            <div>
              <span className="text-emerald-700 font-semibold tracking-wider uppercase text-xs mb-2 block">Every Package Includes</span>
              <h2 className="font-heading text-3xl font-bold mb-6 text-slate-900">Everything Taken Care Of</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {included.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm text-center">
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-700 mx-auto mb-3">
                        <Icon className="w-5 h-5" />
                      </div>
                      <p className="font-semibold text-sm text-slate-900">{item.label}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Sacred sites gallery */}
            <div>
              <span className="text-emerald-700 font-semibold tracking-wider uppercase text-xs mb-2 block">Sacred Sites</span>
              <h2 className="font-heading text-3xl font-bold mb-6 text-slate-900">Places You Will Visit</h2>
              <div className="grid grid-cols-2 gap-4">
                {sites.map((site, i) => (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, scale: 0.97 }}
                    whileInView={{ opacity: 1, scale: 1 }}
                    viewport={{ once: true }}
                    transition={{ delay: i * 0.08 }}
                    className="relative aspect-[4/3] rounded-2xl overflow-hidden group"
                  >
                    <div
                      className="absolute inset-0 bg-cover bg-center transition-transform duration-700 group-hover:scale-110"
                      style={{ backgroundImage: `url('${site.image}')`, backgroundPosition: site.position ?? "center" }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0D2B1D]/90 via-transparent to-transparent" />
                    <div className="absolute bottom-0 left-0 p-4 text-white">
                      <p className="font-heading font-bold text-base">{site.name}</p>
                      <p className="text-xs text-emerald-300 flex items-center gap-1"><MapPin className="w-3 h-3" />{site.location}</p>
                    </div>
                  </motion.div>
                ))}
              </div>
            </div>

        </div>
      </section>

    </div>
  );
}
