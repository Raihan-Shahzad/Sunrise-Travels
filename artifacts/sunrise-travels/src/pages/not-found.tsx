import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Compass, Home, MessageCircle, Phone } from "lucide-react";
import { PHONE, PHONE_INTL, WHATSAPP_NUMBER } from "@/lib/site-config";

export default function NotFound() {
  return (
    <div className="flex min-h-[70vh] w-full items-center justify-center bg-slate-50 px-4 py-20">
      <Card className="w-full max-w-lg">
        <CardContent className="pt-8 pb-8 text-center">
          <div className="mb-4 flex items-center justify-center gap-2">
            <Compass className="h-8 w-8 text-accent-600" />
            <h1 className="font-heading text-2xl font-bold text-slate-900">Page not found</h1>
          </div>

          <p className="mb-8 text-sm leading-relaxed text-slate-600">
            The page you are looking for doesn't exist or may have moved. Let us help you find
            what you need — explore our flights, Hajj and Umrah packages, or get in touch.
          </p>

          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild className="bg-primary text-white hover:bg-primary/90">
              <Link href="/">
                <Home className="mr-2 h-4 w-4" />
                Back to home
              </Link>
            </Button>
            <Button asChild variant="outline" className="border-primary/25 font-semibold text-primary hover:bg-primary/5">
              <Link href="/contact">
                <MessageCircle className="mr-2 h-4 w-4" />
                Contact us
              </Link>
            </Button>
          </div>

          <div className="mt-6 flex flex-col items-center justify-center gap-2 text-sm text-slate-500 sm:flex-row sm:gap-6">
            <a href={`tel:${PHONE_INTL}`} className="flex items-center gap-1.5 hover:text-primary">
              <Phone className="h-4 w-4" />
              {PHONE}
            </a>
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 hover:text-primary"
            >
              <MessageCircle className="h-4 w-4 text-[#25D366]" />
              WhatsApp us
            </a>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
