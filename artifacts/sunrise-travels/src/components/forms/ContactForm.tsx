import { useState } from "react";
import type { CountryCode } from "libphonenumber-js";
import { AlertCircle, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { WHATSAPP_NUMBER } from "@/lib/site-config";
import {
  CountryPhoneInput,
  DEFAULT_PHONE_COUNTRY,
  formatPhone,
  isPhoneNumberPossible,
} from "@/components/forms/CountryPhoneInput";

interface Fields {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
}

type Errors = Partial<Record<keyof Fields, string>>;

const EMPTY_FIELDS: Fields = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  subject: "",
  message: "",
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;

function validate(fields: Fields, country: CountryCode): Errors {
  const errors: Errors = {};

  if (!fields.firstName.trim()) errors.firstName = "Please enter your first name.";

  if (!fields.email.trim()) errors.email = "Please enter your email address.";
  else if (!EMAIL_PATTERN.test(fields.email.trim())) errors.email = "Please enter a valid email address.";

  if (!fields.phone.trim()) errors.phone = "Please enter your phone number.";
  else if (!isPhoneNumberPossible(fields.phone, country)) {
    errors.phone = "Please enter a phone number with a valid length for the selected country.";
  }

  if (!fields.message.trim()) errors.message = "Please tell us how we can help.";

  return errors;
}

function FieldError({ msg }: { msg?: string }) {
  if (!msg) return null;
  return (
    <p className="mt-1.5 flex items-center gap-1 text-xs text-red-600">
      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
      {msg}
    </p>
  );
}

export default function ContactForm() {
  const [fields, setFields] = useState<Fields>(EMPTY_FIELDS);
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>(DEFAULT_PHONE_COUNTRY);
  const [errors, setErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState(false);

  function setField(key: keyof Fields, value: string) {
    const next = { ...fields, [key]: value };
    setFields(next);
    if (submitted) setErrors(validate(next, phoneCountry));
  }

  function handlePhoneCountryChange(country: CountryCode) {
    setPhoneCountry(country);
    if (submitted) setErrors(validate(fields, country));
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    const nextErrors = validate(fields, phoneCountry);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const phone = formatPhone(fields.phone, phoneCountry) || fields.phone.trim();
    const fullName = [fields.firstName.trim(), fields.lastName.trim()].filter(Boolean).join(" ");
    const message = [
      "Hello Sunrise Travels, I have a question.",
      "",
      `Name: ${fullName}`,
      `Email: ${fields.email.trim()}`,
      `Phone: ${phone}`,
      ...(fields.subject.trim() ? [`Subject: ${fields.subject.trim()}`] : []),
      "",
      fields.message.trim(),
    ].join("\n");

    window.location.assign(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`);
  }

  return (
    <div className="bg-white p-8 rounded-2xl shadow-xl border border-slate-100">
      <h3 className="font-heading text-2xl font-bold mb-2 text-slate-900">Send us a Message</h3>
      <p className="mb-6 flex items-center gap-1.5 text-sm text-slate-500">
        <MessageCircle className="h-4 w-4 text-[#25D366]" />
        Opens WhatsApp with your message ready to send.
      </p>
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <Input
              placeholder="First Name"
              value={fields.firstName}
              onChange={(e) => setField("firstName", e.target.value)}
              aria-invalid={!!errors.firstName}
              autoComplete="given-name"
              className={cn(errors.firstName && "border-red-400 focus-visible:ring-red-300")}
            />
            <FieldError msg={errors.firstName} />
          </div>
          <div className="min-w-0">
            <Input
              placeholder="Last Name"
              value={fields.lastName}
              onChange={(e) => setField("lastName", e.target.value)}
              autoComplete="family-name"
            />
          </div>
        </div>
        <div>
          <Input
            type="email"
            placeholder="Email Address"
            value={fields.email}
            onChange={(e) => setField("email", e.target.value)}
            aria-invalid={!!errors.email}
            autoComplete="email"
            className={cn(errors.email && "border-red-400 focus-visible:ring-red-300")}
          />
          <FieldError msg={errors.email} />
        </div>
        <div>
          <CountryPhoneInput
            id="contact-phone"
            country={phoneCountry}
            onCountryChange={handlePhoneCountryChange}
            value={fields.phone}
            onValueChange={(value) => setField("phone", value)}
            placeholder="Phone Number"
            className="h-10 rounded-md"
            error={errors.phone}
          />
          <FieldError msg={errors.phone} />
        </div>
        <Input
          placeholder="Subject"
          value={fields.subject}
          onChange={(e) => setField("subject", e.target.value)}
        />
        <div>
          <Textarea
            placeholder="How can we help you?"
            value={fields.message}
            onChange={(e) => setField("message", e.target.value)}
            aria-invalid={!!errors.message}
            className={cn("min-h-[120px]", errors.message && "border-red-400 focus-visible:ring-red-300")}
          />
          <FieldError msg={errors.message} />
        </div>
        <Button
          type="submit"
          className="w-full h-12 text-lg bg-primary hover:bg-primary-600 text-white"
        >
          Send via WhatsApp
        </Button>
      </form>
    </div>
  );
}
