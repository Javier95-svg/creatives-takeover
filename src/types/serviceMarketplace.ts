export const SERVICE_CATEGORIES = [
  "sales",
  "marketing",
  "website_design",
  "app_design",
  "ops",
  "tech_support",
  // Accelerators, incubators and university programs that partner with us (2026-12-02).
  "programs",
] as const;

export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];
export type ServicePitchDeckType = "pdf" | "pptx";
export type ServiceBookingProvider = "calendly" | "koalendar" | "other" | "manual";

export const SERVICE_CATEGORY_LABELS: Record<ServiceCategory, string> = {
  sales: "Sales",
  marketing: "Marketing",
  website_design: "Website Design",
  app_design: "App Design",
  // Stored key stays "ops"; the label names what these partners actually do.
  ops: "Ops & Automation",
  tech_support: "Tech Support",
  programs: "Programs",
};

export interface MarketplaceService {
  id: string;
  name: string;
  slug: string;
  category: ServiceCategory;
  description: string;
  delivered_by_name: string | null;
  delivered_by_picture_url: string | null;
  delivered_by_picture_focal_x: number | null;
  delivered_by_picture_focal_y: number | null;
  delivered_by_user_id: string | null;
  /**
   * Never sent with listings (2026-11-17): members pay credits to reveal it
   * through the service_contact_email RPC. Only set in the admin editor.
   */
  delivered_by_email: string | null;
  /** Whether the provider has an email a member can pay to reveal. */
  has_contact_email: boolean;
  banner_url: string | null;
  banner_focal_x: number | null;
  banner_focal_y: number | null;
  pitch_deck_url: string | null;
  pitch_deck_type: ServicePitchDeckType | null;
  booking_url: string | null;
  booking_provider: ServiceBookingProvider;
  is_active: boolean;
  is_featured: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateServiceInput {
  name: string;
  slug?: string | null;
  category: ServiceCategory;
  description: string;
  delivered_by_name?: string | null;
  delivered_by_picture_url?: string | null;
  delivered_by_picture_focal_x?: number | null;
  delivered_by_picture_focal_y?: number | null;
  delivered_by_user_id?: string | null;
  delivered_by_email?: string | null;
  banner_url?: string | null;
  banner_focal_x?: number | null;
  banner_focal_y?: number | null;
  pitch_deck_url?: string | null;
  pitch_deck_type?: ServicePitchDeckType | null;
  booking_url?: string | null;
  booking_provider?: ServiceBookingProvider;
  is_active?: boolean;
  is_featured?: boolean;
}
