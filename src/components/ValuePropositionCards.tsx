import { useState, useCallback, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

// Card destinations that robots.txt disallows. Rendering a link to one wastes a
// homepage link slot and asks Google to fetch a URL it is told to skip; the card
// itself still shows, it just does not advertise a crawler-hostile route.
const ROBOTS_DISALLOWED_LINKS = new Set(["/dashboard"]);
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  type CarouselApi,
} from "@/components/ui/carousel";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import TitleFx from "@/components/home/TitleFx";
import { NUTSHELL_CARDS } from "@/components/home/nutshellCards";

const ValuePropositionCards = () => {
  const [api, setApi] = useState<CarouselApi>();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const carouselContentRef = useRef<HTMLDivElement | null>(null);
  const autoScrollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isAutoScrollPaused, setIsAutoScrollPaused] = useState(false);
  const prefersReducedMotion = usePrefersReducedMotion();

  // Handle carousel API setup and sync selected index
  const onSelect = useCallback(() => {
    if (!api) return;
    setSelectedIndex(api.selectedScrollSnap());
  }, [api]);

  // Set up the carousel API listener
  useEffect(() => {
    if (!api) return;
    api.on("select", onSelect);
    onSelect(); // Sync initial state
    return () => {
      api.off("select", onSelect);
    };
  }, [api, onSelect]);

  useEffect(() => {
    if (!api) return;

    if (autoScrollRef.current) {
      clearInterval(autoScrollRef.current);
    }

    if (prefersReducedMotion || isAutoScrollPaused) {
      if (prefersReducedMotion) {
        setIsAutoScrollPaused(true);
      }
      autoScrollRef.current = null;
      return;
    }

    autoScrollRef.current = setInterval(() => {
      api.scrollNext();
    }, 5000);

    return () => {
      if (autoScrollRef.current) {
        clearInterval(autoScrollRef.current);
        autoScrollRef.current = null;
      }
    };
  }, [api, isAutoScrollPaused, prefersReducedMotion]);

  // Navigate to specific card
  const goToCard = (index: number) => {
    if (api) {
      api.scrollTo(index);
      setSelectedIndex(index);
    }
  };

  const handleStopClick = () => {
    setIsAutoScrollPaused((prev) => !prev);
  };

  useEffect(() => {
    const container = carouselContentRef.current;
    if (!container) return;

    const updateHeights = () => {
      const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-value-card]'));
      if (!cards.length) return;

      if (window.innerWidth <= 768) {
        cards.forEach((card) => {
          card.style.height = 'auto';
        });
        return;
      }

      // Reset every card, then measure: reading a height right after each reset
      // forced a full-page layout per card.
      cards.forEach((card) => {
        card.style.height = 'auto';
      });
      const maxHeight = Math.max(...cards.map((card) => card.getBoundingClientRect().height));
      const finalHeight = Math.ceil(maxHeight);
      cards.forEach((card) => {
        card.style.height = `${finalHeight}px`;
      });
    };

    updateHeights();

    const handleResize = () => updateHeights();
    window.addEventListener('resize', handleResize);

    const images = Array.from(container.querySelectorAll<HTMLImageElement>('img'));
    images.forEach((img) => {
      if (img.complete) return;
      img.addEventListener('load', handleResize);
      img.addEventListener('error', handleResize);
    });

    return () => {
      window.removeEventListener('resize', handleResize);
      images.forEach((img) => {
        img.removeEventListener('load', handleResize);
        img.removeEventListener('error', handleResize);
      });
    };
  }, []);

  return (
    <section id="what-you-get" className="value-prop-section section-shell scroll-mt-24">
      <div className="container mx-auto px-4 sm:px-6">
        {/* Section Header */}
        <div className="max-w-3xl mx-auto text-center mb-12 sm:mb-16">
          <Badge variant="outline" className="homepage-section-badge mb-5">
            What's Inside
          </Badge>
          <h2 className="homepage-section-title value-prop-section__title text-3xl sm:text-4xl lg:text-[2.9rem] mb-4">
            <TitleFx variant="spectrum" text="Creatives Takeover in a Nutshell" />
          </h2>
        </div>

        {/* Horizontal Carousel */}
        <div className="max-w-6xl mx-auto">
          <Carousel
            setApi={setApi}
            opts={{
              align: "start",
              loop: true,
            }}
            className="w-full"
          >
            <CarouselContent ref={carouselContentRef} className="-ml-4 items-stretch">
              {NUTSHELL_CARDS.map((card, index) => {
                const Icon = card.icon;
                return (
                  <CarouselItem key={card.title} className="pl-4 basis-full h-full">
                    <Card className="value-prop-card surface-panel trust-outline overflow-hidden h-full relative rounded-4xl" data-value-card>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleStopClick}
                        title={isAutoScrollPaused ? "Resume auto-scroll" : "Pause auto-scroll"}
                        disabled={prefersReducedMotion}
                        className="absolute right-4 top-4 z-10 h-7 px-2 text-xs"
                      >
                        {isAutoScrollPaused ? "Resume" : "Stop"}
                      </Button>
                      <div className="grid md:grid-cols-2 h-full">
                        {/* Image - Left */}
                        <figure className="value-prop-card__media relative h-64 md:h-full md:min-h-[320px]">
                          <img
                            src={card.image}
                            alt={card.imageAlt}
                            className="value-prop-card__image w-full h-full object-cover"
                            loading="lazy"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-background/15 via-transparent to-transparent" />
                        </figure>

                        {/* Content - Right */}
                        <div className="value-prop-card__content p-7 md:p-10 lg:p-12 flex flex-col justify-center md:h-full">
                          <div className="flex items-center gap-3 mb-4">
                            <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                              <Icon className="h-5 w-5 text-primary" />
                            </div>
                            <div>
                              <p className="text-label uppercase tracking-[0.18em] text-muted-foreground">
                                {card.title}
                              </p>
                              <h3 className="value-prop-card__heading font-space-grotesk text-[1.75rem] font-semibold tracking-tight text-foreground">
                                {card.subtitle}
                              </h3>
                            </div>
                          </div>

                          <div className="value-prop-card__body text-sm leading-7 text-muted-foreground space-y-4">
                            {card.description.split('\n\n').map((paragraph, idx) => (
                              <p key={idx}>{paragraph}</p>
                            ))}
                          </div>

                          {/* Each card already carried a `link`, and none of them
                              was ever rendered. This is the homepage's largest
                              section, so it was emitting zero internal links to
                              the destinations it describes. */}
                          {card.link && !ROBOTS_DISALLOWED_LINKS.has(card.link) && (
                            <Link
                              to={card.link}
                              className="value-prop-card__link mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {card.linkLabel || `Explore ${card.subtitle}`}
                              <ArrowRight className="h-4 w-4 shrink-0" />
                            </Link>
                          )}
                        </div>
                      </div>
                    </Card>
                  </CarouselItem>
                );
              })}
            </CarouselContent>
          </Carousel>

          {/* Mobile dot indicators */}
          <div className="flex justify-center mt-2 md:hidden" aria-label="Slide navigation">
            {NUTSHELL_CARDS.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => goToCard(idx)}
                className="no-touch-target grid h-11 !min-w-0 w-9 place-items-center"
                aria-label={`Go to slide ${idx + 1}`}
                aria-current={idx === selectedIndex}
              >
                <span className={`h-1.5 rounded-full transition-all duration-300 ${idx === selectedIndex ? 'w-6 bg-primary' : 'w-1.5 bg-muted-foreground/40'}`} />
              </button>
            ))}
          </div>

          {/* Navigation Buttons */}
          <div className="value-prop-nav hidden md:grid grid-cols-3 gap-3 mt-8 max-w-4xl mx-auto">
            {NUTSHELL_CARDS.map((card, index) => (
              <Button
                key={card.buttonLabel}
                variant={selectedIndex === index ? "default" : "outline"}
                onClick={() => goToCard(index)}
                className={`transition-all duration-200 ${
                  selectedIndex === index
                    ? "bg-primary text-primary-foreground shadow-md"
                    : "hover:border-primary/50"
                }`}
              >
                {card.buttonLabel}
              </Button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default ValuePropositionCards;
