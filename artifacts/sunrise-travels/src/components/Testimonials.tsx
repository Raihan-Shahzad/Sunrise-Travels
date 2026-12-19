import { Star } from "lucide-react";
import { motion } from "framer-motion";
import SectionHeading from "@/components/SectionHeading";
import { GOOGLE_REVIEWS_URL } from "@/lib/site-config";

const testimonials = [
  { name: "Loves travel", rating: 5, text: "Excellent customer service! I've been using Sunrise Travel for the past five years.", date: "Google review" },
  { name: "Ifzana Begum", rating: 5, text: "The staff were super-responsive, polite and extremely knowledgeable.", date: "Google review" },
  { name: "Muhammad Hafeez", rating: 5, text: "I've been buying tickets from Sunrise Travels for 9 years now, and the team has always been very helpful.", date: "Google review" },
  { name: "MUHAAMAD ALTAF", rating: 5, text: "Excellent service, very pleased with prices and staff is very cooperative. Highly recommended.", date: "Google review" },
  { name: "Tabz Khan", rating: 5, text: "Cheap flights, help with NADRA ID cards and visas, and staff who are great help.", date: "Google review" },
  { name: "Saqib Malik", rating: 5, text: "Excellent customer service. Helped me in finding the best flight deals.", date: "Google review" },
];

const scrollItems = [...testimonials, ...testimonials];

export default function Testimonials() {
  return (
    <section className="overflow-hidden bg-[#071B17] py-24 text-white">
      <div className="container mx-auto mb-14 px-4">
        <SectionHeading
          light
          eyebrow="Testimonials"
          title="What our clients say"
          subtitle="Real feedback from our Google Business profile — 4.6/5 from 22 reviews."
        />
        <div className="mt-5 text-center">
          <a
            href={GOOGLE_REVIEWS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 text-sm font-semibold text-amber-300 hover:text-amber-200"
          >
            Read all Google reviews <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>

      <div className="relative flex overflow-hidden">
        <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-[#071B17] to-transparent md:w-28" />
        <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-[#071B17] to-transparent md:w-28" />
        <motion.div
          className="flex gap-6 px-3"
          animate={{ x: ["0%", "-50%"] }}
          transition={{ duration: 40, ease: "linear", repeat: Infinity }}
        >
          {scrollItems.map((t, i) => (
            <div
              key={i}
              className="min-w-[320px] shrink-0 rounded-2xl border border-white/10 bg-white/[0.04] p-8 backdrop-blur-sm md:min-w-[400px]"
            >
              <div className="mb-6 flex text-amber-300">
                {[...Array(t.rating)].map((_, idx) => (
                  <Star key={idx} className="h-4 w-4 fill-current" />
                ))}
              </div>
              <p className="mb-6 font-heading text-lg italic leading-relaxed text-emerald-50/90">
                “{t.text}”
              </p>
              <div className="mt-auto flex items-center justify-between border-t border-white/10 pt-4">
                <p className="text-sm font-semibold text-white">{t.name}</p>
                <p className="text-xs uppercase tracking-[0.14em] text-emerald-50/40">{t.date}</p>
              </div>
            </div>
          ))}
        </motion.div>
      </div>

      <div className="container mx-auto mt-14 px-4">
        <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 rounded-2xl border border-amber-300/25 bg-amber-300/[0.07] p-8 text-center sm:flex-row sm:justify-between sm:text-left">
          <div>
            <p className="font-heading text-xl font-semibold text-white">
              Travelled with us recently?
            </p>
            <p className="mt-1 text-sm leading-relaxed text-emerald-50/60">
              A quick Google review helps other travellers find us — it only takes a minute.
            </p>
          </div>
          <a
            href={GOOGLE_REVIEWS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-amber-300 px-6 py-3 text-sm font-bold text-[#071B17] transition-colors hover:bg-amber-200"
          >
            <Star className="h-4 w-4 fill-current" />
            Leave a Google review
          </a>
        </div>
      </div>
    </section>
  );
}
