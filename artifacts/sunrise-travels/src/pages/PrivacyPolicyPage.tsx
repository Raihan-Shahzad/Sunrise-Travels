import LegalPage, { type LegalSection } from "@/components/legal/LegalPage";
import { EMAIL, PHONE } from "@/lib/site-config";

const sections: LegalSection[] = [
  {
    id: "who-we-are",
    title: "Who we are",
    body: (
      <>
        <p>
          This website is run by <strong>Sunrise Travels Centre Ltd</strong> ("Sunrise Travels", "we", "us"), 211A Dunstable
          Road, Luton, Bedfordshire, LU1 1DD, United Kingdom. We are the controller of the personal data described in this
          policy.
        </p>
        <p>
          We are committed to protecting your privacy and handling your information in line with the UK General Data
          Protection Regulation (UK GDPR) and the Data Protection Act 2018.
        </p>
      </>
    ),
  },
  {
    id: "information-we-collect",
    title: "Information we collect",
    body: (
      <>
        <p>We only collect the information we need to help you with your travel. This may include:</p>
        <ul>
          <li><strong>Contact details</strong> – your name, phone number, email address and postal address.</li>
          <li><strong>Enquiry details</strong> – travel dates, destinations, number of travellers and package preferences you share with us.</li>
          <li><strong>Booking and travel details</strong> – passport details, dates of birth, nationality, visa information and emergency contacts, where needed to book flights, Umrah or Hajj.</li>
          <li><strong>Special category data</strong> – such as health or mobility needs, or religious information implied by a Hajj or Umrah booking, only where you give it to us and it is needed for your trip.</li>
          <li><strong>Payment information</strong> – records of payments made to us. We do not store full card details on this website.</li>
          <li><strong>Communications</strong> – messages you send us by phone, WhatsApp, email or in person.</li>
        </ul>
      </>
    ),
  },
  {
    id: "how-we-collect",
    title: "How we collect your information",
    body: (
      <ul>
        <li>When you send an enquiry through our website, which opens WhatsApp with your message.</li>
        <li>When you subscribe to our newsletter through WhatsApp.</li>
        <li>When you call us, message us on WhatsApp, email us or visit our Luton office.</li>
        <li>When you make a booking with us, whether for yourself or for others in your group.</li>
      </ul>
    ),
  },
  {
    id: "how-we-use",
    title: "How we use your information",
    body: (
      <>
        <p>We use your information to:</p>
        <ul>
          <li>Reply to your enquiries and send you quotes.</li>
          <li>Make and manage bookings with airlines, hotels, transport providers and other suppliers.</li>
          <li>Arrange Umrah and Hajj visas and the documents you need.</li>
          <li>Contact you about your booking, including changes, delays or important travel updates.</li>
          <li>Send you offers and news, where you have agreed to receive them.</li>
          <li>Meet our legal, accounting and regulatory obligations.</li>
        </ul>
      </>
    ),
  },
  {
    id: "legal-basis",
    title: "Our legal basis",
    body: (
      <ul>
        <li><strong>Contract</strong> – to take steps at your request before a booking, and to carry out your booking.</li>
        <li><strong>Legal obligation</strong> – to keep financial records and meet travel and immigration requirements.</li>
        <li><strong>Legitimate interests</strong> – to run and improve our business and reply to enquiries, in ways you would reasonably expect.</li>
        <li><strong>Consent</strong> – for marketing messages, and for special category data where needed. You can withdraw consent at any time.</li>
      </ul>
    ),
  },
  {
    id: "sharing",
    title: "Who we share your information with",
    body: (
      <>
        <p>We never sell your personal data. We only share it where needed, with:</p>
        <ul>
          <li>Airlines, hotels, ground transport and tour providers that deliver your trip.</li>
          <li>Visa and government authorities, including the authorities of the Kingdom of Saudi Arabia for Umrah and Hajj.</li>
          <li>Payment providers, insurers and our professional advisers.</li>
          <li>Service providers that host our website and messaging tools, such as WhatsApp (Meta).</li>
          <li>Regulators, law enforcement or courts where the law requires it.</li>
        </ul>
      </>
    ),
  },
  {
    id: "international-transfers",
    title: "International transfers",
    body: (
      <p>
        Your travel means some of your information must go to suppliers and authorities outside the UK, such as in Saudi
        Arabia or Pakistan. Where we transfer data abroad, we only share what is needed for your booking and take steps to
        protect it in line with UK data protection law.
      </p>
    ),
  },
  {
    id: "retention",
    title: "How long we keep your information",
    body: (
      <p>
        We keep booking and financial records for up to 6 years after your trip, to meet legal and accounting
        requirements. Enquiries that do not become bookings are usually deleted within 2 years. Marketing details are kept
        until you unsubscribe.
      </p>
    ),
  },
  {
    id: "your-rights",
    title: "Your rights",
    body: (
      <>
        <p>Under UK data protection law you have the right to:</p>
        <ul>
          <li>Ask for a copy of the personal data we hold about you.</li>
          <li>Ask us to correct information that is wrong or incomplete.</li>
          <li>Ask us to delete your information, where we no longer need it.</li>
          <li>Object to, or ask us to limit, how we use your information.</li>
          <li>Withdraw consent for marketing at any time.</li>
          <li>Ask us to transfer your information to another organisation.</li>
        </ul>
        <p>
          To use any of these rights, email us at <a href={`mailto:${EMAIL}`} className="font-medium text-primary hover:underline">{EMAIL}</a> or
          call {PHONE}. We will reply within one month.
        </p>
      </>
    ),
  },
  {
    id: "cookies",
    title: "Cookies",
    body: (
      <p>
        Our website does not use advertising or tracking cookies. We may use small files that are strictly needed for the
        site to work. If we add analytics or marketing cookies in the future, we will update this policy and ask for your
        consent where required.
      </p>
    ),
  },
  {
    id: "security",
    title: "Keeping your information safe",
    body: (
      <p>
        We use appropriate technical and organisational measures to protect your information, and only staff who need it
        can access it. No method of sending information over the internet is fully secure, so please avoid sending passport
        or payment details through open messages unless we ask you to.
      </p>
    ),
  },
  {
    id: "complaints",
    title: "Complaints",
    body: (
      <p>
        If you are unhappy with how we have used your information, please contact us first so we can put it right. You also
        have the right to complain to the Information Commissioner's Office (ICO) at{" "}
        <a href="https://ico.org.uk" target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">ico.org.uk</a>{" "}
        or on 0303 123 1113.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to this policy",
    body: <p>We may update this policy from time to time. The latest version will always be on this page, with the date it was last updated.</p>,
  },
];

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      eyebrow="Your data, protected"
      title="Privacy Policy"
      subtitle="How Sunrise Travels collects, uses and protects your personal information."
      lastUpdated="20 December 2026"
      sections={sections}
      otherPage={{ href: "/terms", label: "Terms & Conditions" }}
    />
  );
}
