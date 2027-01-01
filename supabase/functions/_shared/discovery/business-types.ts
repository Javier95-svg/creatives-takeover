/**
 * Kinds of business we keep an open list of (Overture Maps places). The AI
 * picks from this table and code checks the pick, so a search never depends on
 * an invented category. Import-free: the import script uses it too.
 */
export interface BusinessType { key: string; label: string; /** Categories in the open data; "*_restaurant" takes every kind. */ categories: string[]; /** Words a founder may use. */ words: RegExp }

const type = (key: string, label: string, categories: string, words: string): BusinessType =>
  ({ key, label, categories: categories.split(' '), words: new RegExp(`\\b(?:${words})`, 'i') });

export const BUSINESS_TYPES: readonly BusinessType[] = [
  type('restaurant', 'restaurants', 'restaurant *_restaurant steakhouse diner bistro gastropub', 'restaurants?|bistros?|eater(?:y|ies)|trattorias?|brasseries?|diners?\\b|restaurateurs?'),
  type('cafe', 'cafes and coffee shops', 'cafe coffee_shop tea_room cupcake_shop dessert_shop ice_cream_shop', 'caf[eé]s?\\b|coffee|tea ?rooms?|ice.?cream'),
  type('bakery', 'bakeries', 'bakery donut_shop bagel_shop chocolatier', 'baker(?:y|ies|s)|p[aâ]tisser|chocolatiers?|cake'),
  type('bar', 'bars and pubs', 'bar pub wine_bar cocktail_bar beer_bar irish_pub lounge', 'bars?\\b|pubs?\\b|taverns?'),
  type('food_shop', 'food shops and delis', 'delicatessen butcher_shop cheese_shop specialty_foods_store organic_grocery_store health_food_store produce_store fishmonger', 'deli\\b|delis|delicates|butchers?|grocers?|grocery|food shops?|cheese|greengrocers?|farm shops?'),
  type('caterer', 'caterers', 'caterer', 'cater(?:er|ing)'),
  type('brewery', 'breweries, wineries and distilleries', 'brewery winery distillery', 'brewer|winer|distiller|vineyards?'),
  type('hotel', 'hotels and guesthouses', 'hotel bed_and_breakfast inn hostel lodge resort', 'hotels?|hoteliers?|guest ?houses?|b&bs?|bed and breakfast|hostels?|inns?\\b'),
  type('holiday_rental', 'holiday rentals', 'holiday_rental_home vacation_rental_agent cottage service_apartment', 'holiday (?:rentals?|lets?)|vacation rentals?|airbnb|short.?term (?:rentals?|lets?)'),
  type('travel_agency', 'travel agencies and tour operators', 'travel_agent tour_operator travel_service sightseeing_tour_agency', 'travel (?:agen|advis|compan)|tour (?:operators?|guides?|compan)'),
  type('hair_salon', 'hair salons and barbers', 'hair_salon barber hair_stylist', 'hair|barbers?'),
  type('beauty_salon', 'beauty salons and spas', 'beauty_salon nail_salon spa day_spa skin_care_and_makeup waxing eyelash_service', 'beauty|nails?\\b|spas?\\b|cosmetic|aesthetic|lash|salons?'),
  type('tattoo', 'tattoo studios', 'tattoo tattoo_and_piercing', 'tattoo'),
  type('gym', 'gyms and fitness studios', 'gym yoga_studio pilates_studio boxing_class fitness_trainer martial_arts_club sport_or_fitness_facility boot_camp', 'gyms?\\b|fitness|yoga|pilates|personal trainers?|cross.?fit|martial arts?'),
  type('dance_studio', 'dance studios', 'dance_studio', 'danc(?:e|ing)'),
  type('dentist', 'dental practices', 'dental_clinic general_dentistry cosmetic_dentistry orthodontics pediatric_dentistry', 'dent(?:al|ist)|orthodont'),
  type('doctor', 'medical practices', 'doctors_office family_practice primary_care_or_general_clinic internal_medicine dermatology pediatric_clinic', 'doctors?|physicians?|gp (?:surger|practice)|medical (?:practice|clinic|office)|clinics?\\b|dermatolog'),
  type('physio', 'physiotherapists and chiropractors', 'physical_therapy chiropractic massage_therapy acupuncture occupational_therapy', 'physio|physical therap|chiropract|osteopath|massage|acupunct'),
  type('therapist', 'therapists and counsellors', 'counseling psychotherapy psychology life_coach', 'therapists?|psycholog|counsell?ors?|psychotherap|life coach'),
  type('vet', 'veterinary practices', 'veterinarian', 'vets?\\b|veterinar|animal (?:clinic|hospital)'),
  type('pet_service', 'pet groomers, trainers and shops', 'pet_groomer pet_boarding dog_trainer pet_store pet_sitting', 'groom|kennels?|dog (?:trainers?|walkers?)|pet (?:shop|store|sit|care|service|boarding)'),
  type('optician', 'opticians', 'eyewear_store optometry vision_or_eye_care_clinic', 'optic|optomet|eyewear'),
  type('pharmacy', 'pharmacies', 'pharmacy drugstore', 'pharmac|chemists?\\b|drug ?stores?'),
  type('care_home', 'care homes and home care', 'retirement_home assisted_living_facility home_health_care nursing', 'care homes?|nursing homes?|home ?care|elder|retirement|assisted living|senior (?:care|living)'),
  type('childcare', 'nurseries and childcare', 'preschool day_care_preschool child_care_and_day_care', 'nurser|child ?care|day ?care|preschool|kindergarten|cr[eè]che'),
  type('private_school', 'private and language schools', 'private_school language_school music_school art_school specialty_school driving_school cooking_school', '(?:private|language|music|driving|art|cooking) schools?'),
  type('tutor', 'tutoring services', 'tutoring_service test_preparation educational_service', 'tutor'),
  type('florist', 'florists', 'florist flowers_and_gifts_store', 'florists?|flower'),
  type('clothing_shop', 'clothing shops', 'clothing_store womens_clothing_store mens_clothing_store fashion_boutique childrens_clothing_store shoe_store bridal_shop second_hand_clothing_store', 'cloth(?:es|ing)|fashion|boutiques?|apparel|shoe'),
  type('gift_shop', 'gift, toy and craft shops', 'gift_shop toy_store arts_crafts_and_hobby_store hobby_shop souvenir_store comic_books_store', 'gifts?\\b|toys?\\b|crafts?\\b|souvenir|hobby shop'),
  type('bookshop', 'bookshops', 'bookstore', 'book ?(?:shop|store|seller)'),
  type('furniture_shop', 'furniture and homeware shops', 'furniture_store home_goods_store home_decor_store lighting_store antique_store', 'furniture|home ?(?:ware|decor|goods)|antiques?'),
  type('jeweller', 'jewellers', 'jewelry_store', 'jewel'),
  type('bike_shop', 'bike shops', 'bike_store bike_repair_maintenance bike_rental', 'bi(?:ke|cycle)|cycle shop'),
  type('car_repair', 'car repair garages', 'automotive_repair auto_body_shop tire_dealer_and_repair auto_detailing motorcycle_repair', 'garages?\\b|mechanics?|(?:auto|car|vehicle) (?:repair|body|shop|service|detail)'),
  type('car_dealer', 'car dealers', 'auto_dealer used_auto_dealer motorcycle_dealer', '(?:car|auto|vehicle|motorcycle) (?:dealer|sales)'),
  type('builder', 'builders and contractors', 'contractor building_or_construction_service home_developer builder altering_and_remodeling_contractor roofing masonry_concrete kitchen_remodeling bathroom_remodeling', 'builders?\\b|construction|contractors?|roof|renovat|remodel'),
  type('trades', 'plumbers, electricians and trades', 'plumbing electrician hvac_service carpenter painting handyman flooring_contractor windows_installation solar_installation', 'plumb|electrician|hvac|heating|carpent|joiner|painters?\\b|handym|trades ?(?:people|men)|solar install'),
  type('landscaper', 'landscapers and gardeners', 'landscaping gardener tree_service nursery_and_gardening_store lawn_service', 'landscap|gardeners?|lawn|garden cent'),
  type('cleaner', 'cleaning companies', 'home_cleaning office_cleaning janitorial_service cleaning_service carpet_cleaning laundromat dry_cleaning', 'clean(?:er|ing)|janitor|laundr'),
  type('mover', 'movers and storage', 'mover storage_facility self_storage_facility', 'movers?\\b|removals?|moving compan|storage'),
  type('logistics', 'freight and logistics companies', 'freight_and_cargo_service freight_forwarding_agency courier_and_delivery_service motor_freight_trucking distribution_service', 'logistic|freight|haul|truck|courier|shipping|3pl|fleet'),
  type('estate_agent', 'estate agents', 'real_estate_agent real_estate_service commercial_real_estate', 'estate agen|real estate|realtors?|letting agen|realty'),
  type('property_manager', 'property management companies', 'property_management', 'property manage|landlords?|block manage|building manage'),
  type('law_firm', 'law firms', 'attorney_or_law_firm legal_service divorce_and_family_law business_law employment_law immigration_law', 'law ?(?:firms?|yers?|practices?)|attorney|solicitor|legal|notar'),
  type('accountant', 'accountants and bookkeepers', 'accountant bookkeeper tax_service', 'account(?:ant|ing)|bookkeep|tax '),
  type('financial_adviser', 'financial advisers and brokers', 'financial_advising insurance_agency mortgage_broker broker', 'financial (?:advis|plan)|insurance|mortgage|brokers?\\b|wealth'),
  type('consultancy', 'business consultancies', 'business_consulting b2b_business_management_service', 'consultan|consulting'),
  type('recruiter', 'recruitment agencies', 'employment_agency b2b_human_resource_service career_counseling', 'recruit|staffing|employment agen|headhunt|hr (?:agenc|consult)'),
  type('marketing_agency', 'marketing and advertising agencies', 'advertising_agency marketing_agency internet_marketing_service social_media_agency public_relations b2b_marketing_consultant', 'marketing|advertis|agenc(?:y|ies) owners?|digital agenc|seo|pr agenc|creative agenc|social media (?:agen|manag)'),
  type('designer', 'design and web studios', 'graphic_designer web_designer product_design', '(?:graphic|web|product|brand|ux|ui) design|design (?:studio|agenc)|freelance designers?'),
  type('software_company', 'software companies', 'software_development', 'software|saas|app developers?|tech (?:start|compan)|startups?\\b|cto'),
  type('it_service', 'IT service providers', 'information_technology_company it_service_and_computer_repair it_consultant', 'it (?:service|support|compan|manage|provider|consult)|msps?\\b|managed service|cyber'),
  type('architect', 'architects and interior designers', 'architect architectural_designer interior_design landscape_architect', 'architect|interior design'),
  type('engineering', 'engineering firms', 'engineering_service structural_engineer civil_engineer land_surveying', 'engineering (?:firm|consult|compan)|structural engineer|civil engineer|surveyors?'),
  type('photographer', 'photographers and videographers', 'photography_service event_photography_service session_photography_service videographer video_film_production', 'photograph|videograph|film (?:maker|produc)|video produc'),
  type('event_planner', 'event planners and venues', 'party_and_event_planning wedding_planning event_venue event_or_party_service', 'event (?:plan|organi|manag|venue|compan)|wedding|venues?\\b'),
  type('printer', 'printing and sign companies', 'printing_service sign_making commercial_printer t_shirt_printing_service', 'print(?:er|ing)|sign ?(?:maker|writ|compan)'),
  type('manufacturer', 'manufacturers', 'manufacturer industrial_equipment_manufacturer metal_fabricator machine_shop furniture_manufacturer plastic_manufacturer apparel_manufacturer food_beverage_distributor industrial_company', 'manufactur|factor(?:y|ies)|fabricat|industrial|plants? manage|producers?'),
  type('pharma', 'pharmaceutical and biotech companies', 'pharmaceutical_company biotechnology_company pharmaceutical_products_wholesaler', 'pharma(?:ceut)?|biotech|life science|gmp'),
  type('wholesaler', 'wholesalers and distributors', 'wholesaler supplier_or_distributor wholesale_grocer b2b_service import_export_service', 'wholesal|distribut|import|export'),
  type('farm', 'farms', 'farm agricultural_service dairy_farm poultry_farm livestock_breeder', 'farm|growers?|agricult'),
  type('security', 'security companies', 'security_service security_systems', 'security (?:compan|firm|service|guard)'),
  type('charity', 'charities and non-profits', 'charity_organization non_governmental_association social_and_human_service', 'charit|non.?profit|ngo'),
  type('gallery', 'galleries and artist studios', 'art_gallery artist_studio', 'galler|artists?\\b'),
  type('coworking', 'coworking spaces', 'coworking_space', 'co.?working'),
  type('financial_company', 'financial and investment companies', 'investment_management_company financial_service investing', 'compliance|fund manage|investment|fintech|asset manage|banks?\\b'),
];

const byKey = new Map(BUSINESS_TYPES.map((item) => [item.key, item]));
export const businessType = (key: string): BusinessType | undefined => byKey.get(key);

/** The types to search: what the AI picked, when it is in the table, otherwise what the words say. Three at most. */
export function typesFor(picked: unknown, ...texts: Array<string | null | undefined>): string[] {
  const chosen = (Array.isArray(picked) ? picked : []).filter((key): key is string => typeof key === 'string' && byKey.has(key));
  if (chosen.length) return [...new Set(chosen)].slice(0, 3);
  for (const text of texts) {
    if (!text) continue;
    // "Hair salon owners" is hair before beauty: the earliest word in the phrase wins.
    const hits = BUSINESS_TYPES.flatMap((item) => { const at = text.search(item.words); return at < 0 ? [] : [{ key: item.key, at }]; }).sort((a, b) => a.at - b.at);
    if (hits.length) return hits.slice(0, 2).map((hit) => hit.key);
  }
  return [];
}
