import { pitchDeckSample } from "@/data/pitchDeckSample";

export function PitchDeckSampleReport() {
  return (
    <article id="sample-report" aria-labelledby="sample-report-title" className="container mx-auto max-w-3xl scroll-mt-28 px-4 py-12">
      <h2 id="sample-report-title" className="text-2xl font-semibold">{pitchDeckSample.title}</h2>
      <p className="mt-3 text-muted-foreground">{pitchDeckSample.intro}</p>
      {pitchDeckSample.sections.map((section) => (
        <section key={section.heading} className="mt-6">
          <h3 className="text-lg font-semibold">{section.heading}</h3>
          <p className="mt-2 leading-relaxed text-muted-foreground">{section.copy}</p>
        </section>
      ))}
      <a href="#deck-upload" className="mt-6 inline-block font-medium text-primary underline">Review your own PDF</a>
    </article>
  );
}
