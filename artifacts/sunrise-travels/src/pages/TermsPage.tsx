import LegalPage, { type LegalSection } from "@/components/legal/LegalPage";

const sections: LegalSection[] = [
  {
    id: "about-us",
    title: "About us and these terms",
    body: (
      <>
        <p>
          These terms apply to all bookings made with <strong>Sunrise Travels Centre Ltd</strong> ("Sunrise Travels", "we",
          "us"), 211A Dunstable Road, Luton, Bedfordshire, LU1 1DD, United Kingdom, and to your use of this website.
        </p>
        <p>
          Please read them carefully before booking. By confirming a booking with us, you agree to these terms on behalf of
          yourself and everyone named on the booking. Your chosen airline, hotel and other suppliers may also have their own
          terms, which will apply to your booking too.
        </p>
      </>
    ),
  },
  {
    id: "booking",
    title: "Making a booking",
    body: (
      <ul>
        <li>A booking is confirmed once we have received your deposit or full payment and issued a confirmation.</li>
        <li>The lead passenger must be 18 or over and is responsible for all payments and for passing on information to the group.</li>
        <li>Please check your confirmation, tickets and documents as soon as you receive them. Names must match passports exactly. Tell us straight away about any mistakes, as later corrections may cost extra.</li>
        <li>Prices and availability on our website are a guide only and are confirmed at the time of booking.</li>
      </ul>
    ),
  },
  {
    id: "payment",
    title: "Prices and payment",
    body: (
      <ul>
        <li>A non-refundable deposit is due when you book. The amount depends on your package and will be confirmed to you.</li>
        <li>The balance must be paid by the date shown on your confirmation. For flights, full payment may be needed straight away to secure the fare.</li>
        <li>If the balance is not paid on time, we may cancel your booking and keep any cancellation charges due.</li>
        <li>Once your booking is confirmed, prices will only change where allowed by law, for example because of government taxes, fuel surcharges or exchange rates. We will tell you about any such change as soon as possible.</li>
      </ul>
    ),
  },
  {
    id: "umrah-hajj",
    title: "Umrah and Hajj packages",
    body: (
      <ul>
        <li>Umrah packages include the flights, hotels, transport and Ziyarah shown on your confirmation.</li>
        <li>Hajj bookings are handled in person at our Luton office. Places depend on the quota set by the authorities of the Kingdom of Saudi Arabia and cannot be guaranteed until confirmed.</li>
        <li>Visas are issued at the sole discretion of the Saudi authorities. We will help you apply, but we cannot be responsible if a visa is refused, delayed or cancelled.</li>
        <li>Rules, fees and requirements set by the Saudi authorities may change at short notice, and we will pass on any changes that affect you.</li>
        <li>Hotel distances from the Haram and room arrangements are given in good faith and may vary slightly.</li>
      </ul>
    ),
  },
  {
    id: "changes-by-you",
    title: "Changes and cancellations by you",
    body: (
      <>
        <ul>
          <li>Any change or cancellation must be made by the lead passenger, in writing or in person.</li>
          <li>Changes depend on availability and may involve an admin fee plus any charges from airlines, hotels or other suppliers.</li>
          <li>If you cancel, the deposit is non-refundable. Further cancellation charges will depend on how close to departure you cancel and on the supplier's own rules.</li>
          <li>Most airline tickets cannot be refunded or changed once issued, and name changes are often not allowed.</li>
        </ul>
        <p>We will always tell you the exact charges before you confirm a change or cancellation.</p>
      </>
    ),
  },
  {
    id: "changes-by-us",
    title: "Changes and cancellations by us",
    body: (
      <ul>
        <li>We may occasionally need to change part of your booking, for example flight times or hotels. If the change is minor, we will let you know as soon as possible.</li>
        <li>If there is a significant change, you can accept it, choose an alternative, or cancel and get a full refund of the money paid to us for the affected services.</li>
        <li>We are not responsible for changes made by airlines, such as schedule changes or delays, but we will help you with your options.</li>
      </ul>
    ),
  },
  {
    id: "documents",
    title: "Passports, visas and health",
    body: (
      <ul>
        <li>You are responsible for having a valid passport (usually with at least 6 months' validity), visas and any other travel documents needed.</li>
        <li>You are responsible for meeting any vaccination or health requirements, such as the vaccinations required for Umrah and Hajj.</li>
        <li>Please tell us about any medical condition or mobility needs before booking, so we can advise on suitable arrangements.</li>
        <li>We cannot be responsible for costs or losses if you are refused travel or entry because of missing or invalid documents.</li>
      </ul>
    ),
  },
  {
    id: "insurance",
    title: "Travel insurance",
    body: <p>We strongly recommend that everyone travelling takes out suitable travel insurance from the time of booking, covering cancellation, medical expenses and repatriation.</p>,
  },
  {
    id: "liability",
    title: "Our responsibility to you",
    body: (
      <>
        <p>
          We will arrange your booking with reasonable skill and care. Where we act as an agent for airlines or other
          suppliers, the supplier is responsible for providing the service, and their terms and liability limits apply.
        </p>
        <p>
          We are not responsible for events beyond our control, such as extreme weather, natural disasters, pandemics,
          strikes, war, terrorism or government actions. Nothing in these terms limits our liability for death or personal
          injury caused by our negligence, or anything else that cannot be limited by law.
        </p>
      </>
    ),
  },
  {
    id: "complaints",
    title: "Complaints",
    body: (
      <p>
        If something goes wrong during your trip, please tell the supplier and us straight away so we can try to fix it.
        If you are still unhappy, please write to us within 28 days of returning home with your booking reference and full
        details, and we will reply as quickly as we can.
      </p>
    ),
  },
  {
    id: "website",
    title: "Using our website",
    body: (
      <ul>
        <li>We try to keep the information on this website accurate and up to date, but it may change without notice and is not an offer to sell.</li>
        <li>All content, logos and images on this website belong to Sunrise Travels Centre Ltd or are used with permission, and may not be copied without our consent.</li>
        <li>Links to other websites are provided for convenience, and we are not responsible for their content.</li>
        <li>Your personal information is handled as set out in our Privacy Policy.</li>
      </ul>
    ),
  },
  {
    id: "law",
    title: "Governing law",
    body: <p>These terms are governed by the laws of England and Wales, and any disputes will be dealt with by the courts of England and Wales.</p>,
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      eyebrow="Booking with confidence"
      title="Terms & Conditions"
      subtitle="The terms that apply when you book flights, Umrah and Hajj with Sunrise Travels."
      lastUpdated="20 December 2026"
      sections={sections}
      otherPage={{ href: "/privacy", label: "Privacy Policy" }}
    />
  );
}
