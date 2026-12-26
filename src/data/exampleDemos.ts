import type { WorkingDemoV1 } from '../../supabase/functions/_shared/working-demo.ts';

/** Three demos made by the tool from the sentence shown (25 Dec 2026). Invented products; names tidied by hand. */
export const exampleDemos: Array<{ description: string; demo: WorkingDemoV1 }> = [
 {
  "description": "A CRM for tattoo artists with deposits and aftercare reminders.",
  "demo": {
   "kind": "working_demo",
   "v": 1,
   "productName": "Stencilbook",
   "tagline": "Manage tattoo client bookings, collect deposits, and automate aftercare reminders.",
   "layout": "sidebar",
   "look": "night",
   "color": "#e11d48",
   "icon": "user",
   "screens": [
    {
     "id": "bookings",
     "label": "Bookings",
     "icon": "calendar",
     "title": "Client Bookings & Deposits",
     "blocks": [
      {
       "id": "bookings-block-1",
       "type": "stats",
       "items": [
        {
         "label": "Confirmed Sessions",
         "value": "18",
         "note": "This month",
         "countOf": "client-list"
        },
        {
         "label": "Pending Deposits",
         "value": "$450",
         "note": "Awaiting client response"
        }
       ]
      },
      {
       "id": "client-list",
       "type": "list",
       "title": "Upcoming Appointments",
       "style": "rows",
       "items": [
        {
         "id": "b1",
         "title": "Sleeve continuation - Marcus Vance",
         "meta": "Dec 27, 2:00 PM • $150 deposit paid",
         "tag": "Confirmed",
         "icon": "check",
         "badge": {
          "label": "Confirmed",
          "tone": "good"
         },
         "action": {
          "type": "go",
          "screen": "client-detail"
         }
        },
        {
         "id": "b2",
         "title": "Traditional Rose - Chloe Barros",
         "meta": "Dec 28, 11:00 AM • Deposit requested",
         "tag": "Pending Deposit",
         "icon": "clock",
         "badge": {
          "label": "Awaiting Deposit",
          "tone": "warn"
         },
         "action": {
          "type": "go",
          "screen": "client-detail"
         }
        },
        {
         "id": "b3",
         "title": "Geometric Wolf - Liam Osei",
         "meta": "Dec 29, 3:30 PM • $100 deposit paid",
         "tag": "Confirmed",
         "icon": "check",
         "badge": {
          "label": "Confirmed",
          "tone": "good"
         },
         "action": {
          "type": "go",
          "screen": "client-detail"
         }
        }
       ],
       "filters": [
        "Confirmed",
        "Pending Deposit"
       ],
       "all": "All"
      }
     ],
     "subtitle": "Review upcoming sessions and pending payments."
    },
    {
     "id": "aftercare",
     "label": "Aftercare",
     "icon": "bell",
     "title": "Aftercare Reminders",
     "blocks": [
      {
       "id": "reminder-list",
       "type": "list",
       "title": "Scheduled Reminders",
       "style": "cards",
       "items": [
        {
         "id": "r1",
         "title": "Day 3 Wash & Hydrate - Marcus Vance",
         "meta": "Scheduled for Dec 30, 9:00 AM",
         "tag": "Queued",
         "icon": "bell",
         "badge": {
          "label": "Queued",
          "tone": "neutral"
         },
         "action": {
          "type": "toast",
          "message": "Reminder preview opened."
         }
        },
        {
         "id": "r2",
         "title": "Day 1 Initial Wrap - Sarah Jenkins",
         "meta": "Sent Dec 24, 6:00 PM",
         "tag": "Sent",
         "icon": "check",
         "badge": {
          "label": "Sent",
          "tone": "good"
         },
         "action": {
          "type": "toast",
          "message": "Client viewed reminder."
         }
        }
       ],
       "filters": [
        "Sent",
        "Queued"
       ],
       "all": "All"
      },
      {
       "id": "aftercare-block-2",
       "type": "form",
       "title": "Trigger Manual Reminder",
       "fields": [
        {
         "id": "client-name",
         "label": "Client Name",
         "kind": "text",
         "value": "Chloe Barros"
        },
        {
         "id": "reminder-type",
         "label": "Instruction Stage",
         "kind": "select",
         "options": [
          "Day 1 Initial Care",
          "Day 3 Wash & Hydrate",
          "Day 7 Peel & Itch Check"
         ],
         "value": "Day 1 Initial Care"
        }
       ],
       "submit": "Send Reminder Now",
       "action": {
        "type": "add",
        "list": "reminder-list",
        "message": "Aftercare reminder dispatched successfully."
       }
      }
     ],
     "subtitle": "Automated messages sent to clients post-session."
    },
    {
     "id": "client-detail",
     "label": "Client Profile",
     "icon": "user",
     "title": "Client Details",
     "blocks": [
      {
       "id": "profile-detail",
       "type": "detail",
       "title": "Marcus Vance",
       "rows": [
        {
         "label": "Email",
         "value": "marcus.v@example.com"
        },
        {
         "label": "Phone",
         "value": "+1 (555) 382-9102"
        },
        {
         "label": "Active Piece",
         "value": "Left arm full sleeve (Black & Grey)"
        },
        {
         "label": "Deposit Status",
         "value": "$150 Paid"
        }
       ],
       "badge": {
        "label": "Returning Client",
        "tone": "brand"
       }
      },
      {
       "id": "client-detail-block-2",
       "type": "buttons",
       "items": [
        {
         "id": "send-link",
         "label": "Resend Deposit Link",
         "action": {
          "type": "toast",
          "message": "Deposit link sent to client."
         },
         "primary": true
        },
        {
         "id": "back-to-bookings",
         "label": "Return to Bookings",
         "action": {
          "type": "go",
          "screen": "bookings"
         }
        }
       ]
      }
     ],
     "subtitle": "Reference notes and past sessions."
    }
   ],
   "tour": [
    {
     "screen": "bookings",
     "target": "client-list",
     "title": "View your appointments",
     "body": "Here you can see all upcoming tattoo sessions and their deposit statuses."
    },
    {
     "screen": "bookings",
     "target": "b1",
     "title": "Check client records",
     "body": "Click on any booking to view client contact info, active pieces, and payment details."
    },
    {
     "screen": "aftercare",
     "target": "reminder-list",
     "title": "Track automated aftercare",
     "body": "Monitor the schedule of healing instructions sent automatically to your clients."
    },
    {
     "screen": "aftercare",
     "target": "aftercare-block-2",
     "title": "Trigger custom instructions",
     "body": "Use this form to quickly send an immediate aftercare reminder if a client needs extra guidance."
    },
    {
     "screen": "aftercare",
     "target": "reminder-list",
     "title": "See the added reminder",
     "body": "Your new reminder now appears in the queue so you can track its delivery status instantly."
    }
   ],
   "end": {
    "headline": "You are ready to manage your tattoo studio bookings and aftercare.",
    "cta": "Open Your Dashboard"
   }
  }
 },
 {
  "description": "Handmade ceramic mugs, made to order with your drawing on them.",
  "demo": {
   "kind": "working_demo",
   "v": 1,
   "productName": "Mugwright",
   "tagline": "Handmade ceramic mugs, made to order with your drawing on them.",
   "layout": "topbar",
   "design": "studio",
   "look": "warm",
   "color": "#b85d33",
   "icon": "utensils",
   "screens": [
    {
     "id": "shop",
     "label": "Custom Mugs",
     "icon": "bag",
     "title": "Turn your drawing into a ceramic mug",
     "blocks": [
      {
       "id": "shop-block-1",
       "type": "form",
       "title": "Order your custom mug",
       "fields": [
        {
         "id": "drawing",
         "label": "Upload your drawing or sketch",
         "kind": "text",
         "value": "Line_art_cat_sketch.png"
        },
        {
         "id": "glaze",
         "label": "Choose glaze color",
         "kind": "select",
         "options": [
          "Speckled White",
          "Warm Terracotta",
          "Forest Green",
          "Midnight Blue"
         ],
         "value": "Speckled White"
        },
        {
         "id": "notes",
         "label": "Special instructions for the potter",
         "kind": "longtext",
         "value": "Please center the cat sketch on the front side of the mug."
        }
       ],
       "submit": "Place Order ($38)",
       "action": {
        "type": "add",
        "list": "orders-list",
        "message": "Your custom mug order has been placed!"
       }
      },
      {
       "id": "shop-block-2",
       "type": "buttons",
       "items": [
        {
         "id": "view-studio-btn",
         "label": "View My Orders",
         "action": {
          "type": "go",
          "screen": "studio"
         }
        }
       ]
      }
     ],
     "subtitle": "Hand-thrown in our studio, glazed, and fired with your exact artwork."
    },
    {
     "id": "studio",
     "label": "My Orders",
     "icon": "package",
     "title": "Track your handmade mugs",
     "blocks": [
      {
       "id": "orders-list",
       "type": "list",
       "title": "Active Orders",
       "style": "cards",
       "items": [
        {
         "id": "order-1",
         "title": "Custom Cat Sketch Mug",
         "meta": "Speckled White glaze • Ordered Dec 25",
         "tag": "Throwing",
         "value": "$38.00",
         "icon": "utensils",
         "badge": {
          "label": "Throwing on wheel",
          "tone": "brand"
         }
        },
        {
         "id": "order-2",
         "title": "Child's Portrait Mug",
         "meta": "Warm Terracotta glaze • Ordered Dec 18",
         "tag": "Glazing",
         "value": "$38.00",
         "icon": "utensils",
         "badge": {
          "label": "Applying glaze",
          "tone": "neutral"
         }
        },
        {
         "id": "order-3",
         "title": "Mountain Skyline Mug",
         "meta": "Forest Green glaze • Ordered Dec 10",
         "tag": "Shipped",
         "value": "$38.00",
         "icon": "truck",
         "badge": {
          "label": "Delivered",
          "tone": "good"
         }
        }
       ],
       "filters": [
        "Throwing",
        "Glazing"
       ],
       "all": "All"
      },
      {
       "id": "studio-block-2",
       "type": "buttons",
       "items": [
        {
         "id": "back-to-shop-btn",
         "label": "Order Another Mug",
         "action": {
          "type": "go",
          "screen": "shop"
         },
         "primary": true
        }
       ]
      }
     ],
     "subtitle": "Follow along as your drawing goes from sketch to fired ceramic."
    },
    {
     "id": "about",
     "label": "Studio Info",
     "icon": "star",
     "title": "About our pottery studio",
     "blocks": [
      {
       "id": "about-block-1",
       "type": "text",
       "body": "Every mug starts as a ball of stoneware clay on the potter's wheel. Once leather-hard, we carefully carve or paint your submitted drawing directly onto the ceramic surface before the initial bisque firing, followed by hand-dipping in your chosen glaze.",
       "title": "How it works"
      }
     ],
     "subtitle": "Handcrafted in small batches with food-safe glazes."
    }
   ],
   "tour": [
    {
     "screen": "shop",
     "target": "shop-block-1",
     "title": "Upload your sketch",
     "body": "Select an image file of your drawing to put onto the ceramic mug.",
     "look": true
    },
    {
     "screen": "shop",
     "target": "shop-block-1",
     "title": "Pick a glaze finish",
     "body": "Choose from our studio's signature handcrafted glaze colors.",
     "look": true
    },
    {
     "screen": "shop",
     "target": "shop-block-1",
     "title": "Place your order",
     "body": "Submit this form to send your drawing to our pottery studio and add your piece to the production list."
    },
    {
     "screen": "studio",
     "target": "orders-list",
     "title": "View your mug's progress",
     "body": "See your new order appear in this list, updating as the potter crafts your piece by hand."
    }
   ],
   "end": {
    "headline": "You can now order custom handmade ceramic mugs from your drawings.",
    "cta": "Start your mug"
   }
  }
 },
 {
  "description": "Meal planning for families with a child who has food allergies.",
  "demo": {
   "kind": "working_demo",
   "v": 1,
   "productName": "Safe Supper",
   "tagline": "Plan allergy-safe family meals without missing a beat.",
   "layout": "phone",
   "design": "pop",
   "look": "warm",
   "color": "#10b981",
   "icon": "leaf",
   "screens": [
    {
     "id": "profile",
     "label": "Allergies",
     "icon": "shield",
     "title": "Family Allergy Profile",
     "blocks": [
      {
       "id": "allergy-list",
       "type": "list",
       "title": "Active Restrictions",
       "style": "rows",
       "items": [
        {
         "id": "al-1",
         "title": "Leo (Son)",
         "meta": "Severe Peanut & Tree Nut Allergy",
         "tag": "Severe",
         "value": "Strict Avoid",
         "icon": "shield",
         "badge": {
          "label": "Epipen Carried",
          "tone": "bad"
         },
         "action": {
          "type": "toast",
          "message": "Restrictions updated"
         }
        },
        {
         "id": "al-2",
         "title": "Maya (Daughter)",
         "meta": "Lactose Intolerance",
         "tag": "Mild",
         "value": "Dairy Free",
         "icon": "leaf",
         "badge": {
          "label": "Enzyme Safe",
          "tone": "warn"
         },
         "action": {
          "type": "toast",
          "message": "Restrictions updated"
         }
        }
       ],
       "filters": [
        "Severe",
        "Mild"
       ],
       "all": "All"
      },
      {
       "id": "add-allergy",
       "type": "form",
       "title": "Add Family Member Restriction",
       "fields": [
        {
         "id": "f-name",
         "label": "Name & Relation",
         "kind": "text",
         "value": "Sam (Partner)"
        },
        {
         "id": "f-allergy",
         "label": "Allergen",
         "kind": "text",
         "value": "Gluten"
        },
        {
         "id": "f-severity",
         "label": "Severity",
         "kind": "select",
         "options": [
          "Severe",
          "Mild",
          "Preference"
         ],
         "value": "Mild"
        }
       ],
       "submit": "Save Restriction",
       "action": {
        "type": "add",
        "list": "allergy-list",
        "message": "New restriction added to family profile"
       }
      }
     ],
     "subtitle": "Track strict intolerances and safe ingredients."
    },
    {
     "id": "planner",
     "label": "Meal Plan",
     "icon": "calendar",
     "title": "This Week's Safe Menu",
     "blocks": [
      {
       "id": "weekly-schedule",
       "type": "schedule",
       "title": "",
       "days": [
        {
         "label": "Mon",
         "slots": [
          {
           "id": "s-1",
           "time": "18:00",
           "title": "Sunflower Seed Pesto Pasta (Nut-Free)"
          }
         ]
        },
        {
         "label": "Tue",
         "slots": [
          {
           "id": "s-2",
           "time": "18:30",
           "title": "Oat-Crusted Baked Chicken"
          }
         ]
        },
        {
         "label": "Wed",
         "slots": [
          {
           "id": "s-3",
           "time": "18:00",
           "title": "Coconut Milk Black Bean Tacos"
          }
         ]
        }
       ]
      },
      {
       "id": "planner-block-2",
       "type": "buttons",
       "items": [
        {
         "id": "btn-gen",
         "label": "Generate New Safe Week",
         "action": {
          "type": "go",
          "screen": "grocery"
         },
         "primary": true
        }
       ]
      }
     ],
     "subtitle": "Tested recipes free of all family allergens."
    },
    {
     "id": "grocery",
     "label": "Grocery List",
     "icon": "cart",
     "title": "Allergy-Safe Grocery List",
     "blocks": [
      {
       "id": "groceries",
       "type": "list",
       "title": "Pantry & Produce",
       "style": "checklist",
       "items": [
        {
         "id": "g-1",
         "title": "Organic Sunflower Seeds",
         "meta": "Aisle 4 - Nut Free Facility",
         "tag": "Pantry",
         "value": "2 bags",
         "icon": "package",
         "badge": {
          "label": "Verified Safe",
          "tone": "good"
         },
         "action": {
          "type": "set",
          "target": "g-1",
          "badge": {
           "label": "In Cart",
           "tone": "neutral"
          },
          "message": "Marked as bought"
         }
        },
        {
         "id": "g-2",
         "title": "Gluten-Free Tortillas",
         "meta": "Aisle 2 - Certified GF",
         "tag": "Pantry",
         "value": "1 pack",
         "icon": "package",
         "badge": {
          "label": "Verified Safe",
          "tone": "good"
         },
         "action": {
          "type": "set",
          "target": "g-2",
          "badge": {
           "label": "In Cart",
           "tone": "neutral"
          },
          "message": "Marked as bought"
         }
        },
        {
         "id": "g-3",
         "title": "Fresh Avocados",
         "meta": "Produce Section",
         "tag": "Produce",
         "value": "5 count",
         "icon": "leaf",
         "badge": {
          "label": "Fresh",
          "tone": "good"
         },
         "action": {
          "type": "set",
          "target": "g-3",
          "badge": {
           "label": "In Cart",
           "tone": "neutral"
          },
          "message": "Marked as bought"
         }
        }
       ],
       "filters": [
        "Produce",
        "Pantry"
       ],
       "all": "All"
      }
     ],
     "subtitle": "Grouped by aisle with allergen cross-check active."
    }
   ],
   "tour": [
    {
     "screen": "profile",
     "target": "add-allergy",
     "title": "Enter family allergies",
     "body": "Add each family member's specific food restrictions so the planner knows exactly what to avoid."
    },
    {
     "screen": "profile",
     "target": "allergy-list",
     "title": "See active restrictions",
     "body": "Your restrictions appear here instantly, categorized by severity to guide every meal decision."
    },
    {
     "screen": "planner",
     "target": "weekly-schedule",
     "title": "Review safe dinners",
     "body": "Browse a complete weekly menu built entirely around your family's verified safe ingredients."
    },
    {
     "screen": "grocery",
     "target": "groceries",
     "title": "Check off safe groceries",
     "body": "Tap any item on your aisle-sorted shopping list to check it off as you fill your cart."
    }
   ],
   "end": {
    "headline": "Plan allergy-safe meals for your family with total peace of mind.",
    "cta": "Start Meal Planning"
   }
  }
 }
];
