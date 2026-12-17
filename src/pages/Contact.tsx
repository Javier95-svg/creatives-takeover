import SEO, { createContactPageSchema, createBreadcrumbSchema } from "@/components/SEO";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { usePageTopOffset } from "@/hooks/usePageTopOffset";

const Contact = () => {
  const topOffset = usePageTopOffset();
  // Structured data for Contact page
  const structuredData = [
    createContactPageSchema(),
    createBreadcrumbSchema([
      { name: 'Home', url: '/' },
      { name: 'Contact', url: '/contact' }
    ])
  ];

  return (
    <>
      <SEO
        title="Contact Creatives Takeover - Get In Touch"
        description="Contact Creatives Takeover. We're here to help with product questions, partnerships, and support. Reach out and we'll get back within 1-2 business days."
        keywords="contact Creatives Takeover, support, customer service, partnerships, business inquiries, creative platform support"
        url="/contact"
        canonical="https://creatives-takeover.com/contact"
        image="/og-founders-compass-2026-09.png"
        structuredData={structuredData}
      />
      <div className="min-h-screen bg-background">
        <Navigation />
        <main className={`container mx-auto px-6 pb-24 ${topOffset}`}>
          <header className="mb-8">
            <h1 className="text-3xl md:text-5xl font-bold">Contact</h1>
            <p className="mt-4 text-muted-foreground max-w-2xl">Reach out for product questions, partnerships, or support. We'll get back within 1–2 business days.</p>
          </header>
          <section className="grid gap-6 md:grid-cols-2">
            <article className="p-6 rounded-lg border bg-card">
              <h2 className="text-xl font-semibold">Email</h2>
              <a href="mailto:javier@creatives-takeover.com" className="mt-2 text-muted-foreground hover:text-primary transition-colors duration-200 block">javier@creatives-takeover.com</a>
            </article>
            {/* Universities, accelerators and funds arrive here from the
                Platform Tour at /demo, which had nowhere to send them before. */}
            <article className="p-6 rounded-lg border bg-card">
              <h2 className="text-xl font-semibold">Programs and partnerships</h2>
              <p className="mt-2 text-muted-foreground">
                For incubators, accelerators and universities, see{" "}
                <a href="/enterprise" className="underline underline-offset-4 hover:text-foreground transition-colors">Creatives Takeover for programs</a>
                . For VCs and family offices, see{" "}
                <a href="/for-investors" className="underline underline-offset-4 hover:text-foreground transition-colors">Creatives Takeover for investors</a>
                . Both pages have a short form, or email us directly.
              </p>
              <a href="mailto:javier@creatives-takeover.com?subject=Program%20partnership"
                 className="mt-2 text-muted-foreground hover:text-primary transition-colors duration-200 block">
                javier@creatives-takeover.com
              </a>
            </article>
            <article className="p-6 rounded-lg border bg-card">
              <h2 className="text-xl font-semibold">Community</h2>
              <p className="mt-2 text-muted-foreground">
                Join us on{" "}
                <a href="https://www.linkedin.com/company/creatives-takeover" target="_blank" rel="noopener noreferrer"
                   className="underline underline-offset-4 hover:text-foreground transition-colors">LinkedIn</a>{" "}
                to connect with the team and the community.
              </p>
            </article>
          </section>
        </main>
        <Footer />
      </div>
    </>
  )
}

export default Contact;
