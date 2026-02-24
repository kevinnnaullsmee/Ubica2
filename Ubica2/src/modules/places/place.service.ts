import { prisma } from "../../config/prisma";
import { CreatePlaceDTO, UpdatePlaceDTO } from "./place.schema";
import { slugify } from "../../shared/utils/slug";
import { getPagination } from "../../shared/utils/pagination";
import { isOpenNow } from "../../shared/utils/time";
import { OpeningHour, Place } from "@prisma/client";

const buildUniqueSlug = async (cityId: string, name: string) => {
  const base = slugify(name);
  let slug = base;
  let counter = 1;
  while (true) {
    const exists = await prisma.place.findFirst({
      where: { cityId, slug },
      select: { id: true },
    });
    if (!exists) return slug;
    counter += 1;
    slug = `${base}-${counter}`;
  }
};

export const createPlace = async (data: CreatePlaceDTO, ownerUserId: string) => {
  const slug = await buildUniqueSlug(data.cityId, data.name);

  return prisma.place.create({
    data: {
      ownerUserId,
      cityId: data.cityId,
      placeTypeId: data.placeTypeId,
      name: data.name,
      slug,
      description: data.description,
      addressLine: data.addressLine,
      neighborhood: data.neighborhood,
      latitude: data.latitude,
      longitude: data.longitude,
      priceLevel: data.priceLevel,
      status: data.status || "DRAFT",
      contacts: data.contacts ? { create: data.contacts } : undefined,
      socialLinks: data.socialLinks ? { create: data.socialLinks } : undefined,
      openingHours: data.openingHours
        ? {
            create: data.openingHours.map((h) => ({
              weekday: h.weekday,
              openTime: h.openTime ? new Date(`1970-01-01T${h.openTime}Z`) : null,
              closeTime: h.closeTime ? new Date(`1970-01-01T${h.closeTime}Z`) : null,
              isClosed: h.isClosed ?? false,
            })),
          }
        : undefined,
    },
  });
};

export const updatePlace = async (
  placeId: string,
  data: UpdatePlaceDTO,
  userId: string,
  isAdmin: boolean
) => {
  const place = await prisma.place.findUnique({ where: { id: placeId } });
  if (!place) throw new Error("Lugar no existe");
  if (!isAdmin && place.ownerUserId !== userId) {
    throw new Error("No autorizado");
  }

  const updates: any = { ...data };
  if (data.name && data.name !== place.name) {
    updates.slug = await buildUniqueSlug(place.cityId, data.name);
  }

  return prisma.place.update({
    where: { id: placeId },
    data: updates,
  });
};

export const getPlaceById = async (placeId: string) => {
  return prisma.place.findUnique({
    where: { id: placeId },
    include: {
      city: true,
      placeType: true,
      contacts: true,
      socialLinks: true,
      openingHours: true,
      photos: true,
    },
  });
};

export const listPlaces = async (query: any, userId?: string, role?: string) => {
  const page = Number(query.page) || 1;
  const pageSize = Number(query.pageSize) || 10;
  const { skip, take } = getPagination(page, pageSize);

  const cityId = query.cityId as string | undefined;
  const placeTypeId = query.placeTypeId as string | undefined;
  const status = query.status as string | undefined;
  const search = query.search as string | undefined;
  const priceLevel = query.priceLevel ? Number(query.priceLevel) : undefined;

  const where: any = {
    deletedAt: null,
  };

  if (cityId) where.cityId = cityId;
  if (placeTypeId) where.placeTypeId = placeTypeId;
  if (priceLevel) where.priceLevel = priceLevel;
  if (search) where.name = { contains: search, mode: "insensitive" };

  if (!role || (role !== "ADMIN" && role !== "OWNER")) {
    where.status = "PUBLISHED";
  } else if (status) {
    where.status = status;
  }

  const [total, items] = await Promise.all([
    prisma.place.count({ where }),
    prisma.place.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: {
        city: true,
        placeType: true,
        openingHours: true,
      },
    }),
  ]);

  let results = items as (Place & { openingHours: OpeningHour[]; city: { timezone: string } | null })[];
  if (query.openNow === "true") {
    results = results.filter((place) => {
      const timezone = place.city?.timezone;
      if (!timezone) return false;
      return place.openingHours.some((h) =>
        isOpenNow(h.weekday, h.openTime, h.closeTime, h.isClosed, timezone)
      );
    });
  }

  return {
    page,
    pageSize,
    total,
    items: results,
  };
};

export const setPlaceStatus = async (
  placeId: string,
  status: "DRAFT" | "PUBLISHED" | "SUSPENDED"
) => {
  return prisma.place.update({
    where: { id: placeId },
    data: { status },
  });
};
