import { Handshake } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * The label on a program partner's Accelerator Hunt listing
 * (funding_opportunities.is_partner). Display only: partners never rank higher. The title
 * says what the label means, so founders can read it as a disclosure.
 */
export const PARTNER_LABEL = "Partner";
export const PARTNER_TITLE = "A program partner of Creatives Takeover. Listings are ordered the same way for every program.";

const PartnerBadge = ({ className }: { className?: string }) => (
  <Badge
    variant="outline"
    title={PARTNER_TITLE}
    className={cn("gap-1 border-primary/30 bg-primary/10 text-xs font-medium text-primary hover:bg-primary/15", className)}
  >
    <Handshake className="h-3 w-3" aria-hidden="true" />
    {PARTNER_LABEL}
  </Badge>
);

export default PartnerBadge;
