import { useEffect, type ReactNode } from "react";
import { Link } from "wouter";
import { Phone, Mail, MapPin } from "lucide-react";
import PageHero from "@/components/PageHero";
import { PHONE, PHONE_INTL, EMAIL } from "@/lib/site-config";

export type LegalSection = { id: string; title: string; body: ReactNode };

type LegalPageProps = {
  eyebrow: string;
  title: string;
  subtitle: string;
  lastUpdated: string;
  sections: LegalSection[];
  otherPage: { href: string; label: string };
};

export default function LegalPage({ eyebrow, title, subtitle, lastUpdated, sections, otherPage }: LegalPageProps) {
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
  }, []);

  return (
    <div className="min-h-screen bg-slate-50">
      <PageHero eyebrow={eyebrow} title={title} subtitle={subtitle} />

      <section className="container mx-auto px-4 py-12 md:py-16">
        <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[260px_1fr]">
          {/* Contents */}
          <aside className="lg:sticky lg:top-48 lg:self-start">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-600">On this page</p>
              <ol className="mt-4 space-y-2 text-sm">
                {sections.map((s, i) => (
                  <li key={s.id}>
                    <a href={`#${s.id}`} className="flex gap-2 text-slate-600 transition hover:text-primary">
                      <span className="w-5 shrink-0 font-semibold text-slate-400">{i + 1}.</span>
                      <span>{s.title}</span>
                    </a>
                  </li>
                ))}
              </ol>
              <div className="mt-6 border-t border-slate-100 pt-4 text-sm">
                <Link href={otherPage.href} className="font-semibold text-primary hover:underline">
                  {otherPage.label} →
                </Link>
              </div>
            </div>
          </aside>

          {/* Content */}
          <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-10">
            <p className="text-sm text-slate-500">Last updated: {lastUpdated}</p>
            <div className="mt-8 space-y-10">
              {sections.map((s, i) => (
                <section key={s.id} id={s.id} className="scroll-mt-40">
                  <h2 className="font-heading text-xl font-bold text-slate-900 md:text-2xl">
                    <span className="mr-2 text-amber-600">{i + 1}.</span>
                    {s.title}
                  </h2>
                  <div className="mt-3 space-y-3 leading-relaxed text-slate-600 [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_strong]:text-slate-800 [&_ul]:space-y-1.5">
                    {s.body}
                  </div>
                </section>
              ))}
            </div>

            <div className="mt-12 rounded-xl bg-emerald-50 p-6">
              <h3 className="font-heading text-lg font-bold text-slate-900">Questions?</h3>
              <p className="mt-1 text-sm text-slate-600">Our team at Sunrise Travels Centre Ltd is happy to help.</p>
              <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                <a href={`tel:${PHONE_INTL}`} className="flex items-center gap-2 font-medium text-primary hover:underline">
                  <Phone className="h-4 w-4 shrink-0" /> {PHONE}
                </a>
                <a href={`mailto:${EMAIL}`} className="flex min-w-0 items-center gap-2 font-medium text-primary hover:underline">
                  <Mail className="h-4 w-4 shrink-0" /> <span className="truncate">{EMAIL}</span>
                </a>
                <span className="flex items-center gap-2 text-slate-600">
                  <MapPin className="h-4 w-4 shrink-0" /> 211A Dunstable Road, Luton, LU1 1DD
                </span>
              </div>
            </div>
          </article>
        </div>
      </section>
    </div>
  );
}
