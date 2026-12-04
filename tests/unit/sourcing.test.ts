import { describe, expect, it } from "vitest";
import { shortlist, type Sourceable } from "@/lib/domain/sourcing";

const seller = (
  id: string,
  category: string,
  day: number,
  listings?: readonly { title: string; category: string }[],
): Sourceable => ({
  id,
  category,
  createdAt: new Date(`2026-11-${String(day).padStart(2, "0")}T10:00:00Z`),
  ...(listings ? { listings } : {}),
});

describe("shortlist — Nigerian niche and multi-category shops", () => {
  it("matches a provisions/supermarket shop to everyday grocery items", () => {
    const contacts = [
      seller("printing", "printing, branding, banners", 1),
      seller("provisions", "provisions and groceries", 2),
      seller("solar", "solar panels, inverters, batteries", 3),
    ];
    const picked = shortlist(contacts, "5 cartons of Indomie, Peak milk, Milo and detergent");
    expect(picked.map((c) => c.id)).toContain("provisions");
    expect(picked.map((c) => c.id)).not.toContain("printing");
  });

  it("ranks a perfume specialist ahead of a multi-category store on a perfume request", () => {
    const contacts = [
      seller("general-mart", "provisions, cosmetics, household items", 1),
      seller("perfume-shop", "perfumes, body sprays, cologne", 2),
    ];
    const picked = shortlist(contacts, "Lattafa perfume");
    expect(picked.map((c) => c.id)).toEqual(["perfume-shop", "general-mart"]);
  });

  it("matches a multi-category shop via its active marketplace listings", () => {
    const contacts = [
      seller("variety-hub", "provisions and general merchandise", 1, [
        { title: "Oraimo powerbank 20000mAh", category: "Phones and accessories" },
      ]),
      seller("tailor", "bespoke tailoring and ankara", 2),
    ];
    const picked = shortlist(contacts, "20000mAh powerbank");
    expect(picked.map((c) => c.id)).toEqual(["variety-hub"]);
  });

  it("uses variety, general merchandise, and supermarket shops as MIN_SHORTLIST fallback", () => {
    const contacts = [
      seller("printer", "large format printing", 1),
      seller("variety", "variety store and general merchandise", 2),
      seller("minimart", "neighbourhood minimart", 3),
      seller("tailor", "ankara and tailoring", 4),
    ];
    const picked = shortlist(contacts, "industrial thermometer");
    expect(picked.map((c) => c.id)).toEqual(["variety", "minimart"]);
  });

  it("matches automobile and smart-tech conglomerate arms cleanly", () => {
    const contacts = [
      seller("motors", "automobiles and parts, brake pads, tyres", 1),
      seller("tech", "smart gadgets & tech, routers, drones, engineering sensors", 2),
      seller("food", "provisions and groceries", 3),
    ];
    expect(shortlist(contacts, "Toyota Camry brake pads and tyres").map((c) => c.id)).toEqual(["motors"]);
    expect(shortlist(contacts, "MikroTik router and IoT sensors").map((c) => c.id)).toEqual(["tech"]);
  });
});
