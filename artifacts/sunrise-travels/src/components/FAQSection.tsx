import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import SectionHeading from "@/components/SectionHeading";

const faqs = [
  {
    question: "Do you only provide flights to Pakistan?",
    answer: "No, while we specialize in travel to Pakistan and Saudi Arabia, we offer highly competitive worldwide flights to any destination. We work with all major airlines including Emirates, Qatar Airways, British Airways, and more."
  },
  {
    question: "What baggage allowance is included on my flight?",
    answer: "Baggage allowances are set by the airline and the fare class you book. We confirm the exact checked and cabin allowance for every ticket before booking, and we can usually add extra baggage at the time of booking for a lower price than at the airport."
  },
  {
    question: "Can I change or cancel my flight after booking?",
    answer: "Yes. Most tickets can be changed or cancelled subject to the airline's fare rules. Our team handles the amendment or refund request for you and confirms any airline fee before proceeding, so there are no surprises."
  },
  {
    question: "What is included in your Umrah packages?",
    answer: "Our comprehensive Umrah packages typically include return flights, accommodation in Makkah and Madinah, transportation between airports and hotels, and guided Ziyarah tours. We offer Economy, Standard, and Premium tiers to suit your budget."
  },
  {
    question: "How do group movements work during Umrah?",
    answer: "Your group travels together with a dedicated guide who manages transfers between Jeddah, Makkah, and Madinah, coordinates hotel check-ins, and leads the Ziyarah tours. Daily timings are shared with the group in advance so you can plan your worship with ease."
  },
  {
    question: "When should I book my Hajj package?",
    answer: "Hajj places are limited and allocated well before the season, so we recommend booking as early as possible — ideally several months ahead. Early booking gives you the widest choice of hotels near the Haram and preferred flight dates."
  },
  {
    question: "How is the Hajj itinerary structured?",
    answer: "Our Hajj packages follow the full ritual schedule, with accommodation in Makkah and Madinah, guided transfers between the holy sites, and an experienced group leader throughout. We share a detailed day-by-day itinerary before departure so you know exactly where you will be at each stage."
  },
];

export default function FAQSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section className="bg-white py-24">
      <div className="container mx-auto max-w-4xl px-4">
        <SectionHeading
          eyebrow="Common Questions"
          title="Frequently asked questions"
          className="mb-14"
        />

        <div className="divide-y divide-slate-200 border-y border-slate-200">
          {faqs.map((faq, index) => (
            <div key={index}>
              <button
                className="flex w-full items-center justify-between gap-8 py-6 text-left focus:outline-none"
                onClick={() => setOpenIndex(openIndex === index ? null : index)}
              >
                <span className="font-heading text-lg font-semibold text-slate-900 md:text-xl">
                  {faq.question}
                </span>
                <ChevronDown
                  className={`h-5 w-5 shrink-0 transition-transform duration-300 ${
                    openIndex === index ? "rotate-180 text-accent-600" : "text-slate-400"
                  }`}
                />
              </button>

              <AnimatePresence initial={false}>
                {openIndex === index && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.3 }}
                  >
                    <div className="max-w-3xl pb-6 leading-relaxed text-slate-600">
                      {faq.answer}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
